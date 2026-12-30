import { watchExit } from './signed-exit-observer.mjs';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { finishDesktop } from './signed-process-boundary.mjs';

// Serialized into the isolated launcher's main process. Playwright's close
// handler catches errors evaluating app.quit() and then awaits process exit.
// Acknowledge a single scheduled Quit separately, as in the Timeline gate.
export function scheduleLauncherQuit({ app, BrowserWindow }, file) {
  const fs = process.getBuiltinModule('fs');
  const start = performance.now();
  const windows = BrowserWindow.getAllWindows();
  if (windows.length !== 1) throw Error('Expected just the launcher');
  fs.writeFileSync(file, 'accepted 0\n', { flag: 'wx' });
  const record = (phase) =>
    fs.appendFileSync(
      file,
      phase + ' ' + Math.round(performance.now() - start) + '\n',
    );
  for (const phase of ['before-quit', 'will-quit']) {
    app.on(phase, (event) =>
      record(phase + (event.defaultPrevented ? '-held' : '')),
    );
  }
  windows[0].once('closed', () => record('closed'));
  app.once('quit', (_event, code) => record(code === 0 ? 'quit' : 'abnormal'));
  setTimeout(() => {
    record('requested');
    app.quit();
  }, 0);
  return true;
}

export function verifyQuitTrace(trace, mark) {
  const phases = [];
  for (const line of trace.trimEnd().split('\n')) {
    const match =
      /^(accepted|requested|before-quit(?:-held)?|closed|will-quit(?:-held)?|quit|abnormal) (\d{1,6})$/.exec(
        line,
      );
    if (!match || phases.length >= 24) return false;
    phases.push(match[1]);
    mark('CLOCK signed-quit ' + match[1] + ' ms=' + match[2]);
  }
  return (
    phases.join(' ') ===
    'accepted requested before-quit-held before-quit closed will-quit quit'
  );
}

export async function quitLauncher(application, profile, mark) {
  const file = join(profile, 'signed-quit.trace');
  let verified = false;
  const observer = watchExit(application, mark);
  try {
    await finishDesktop(
      application,
      async () => {
        const closed = once(application, 'close');
        const request = application
          .evaluate(scheduleLauncherQuit, file)
          .then((accepted) => {
            if (accepted !== true)
              throw Error('Launcher did not acknowledge Quit');
            observer.accepted();
          });
        await Promise.all([request, closed]);
      },
      mark,
    );
  } finally {
    observer.stop();
    // Preserve the original failure. Never forward paths or exception text.
    try {
      verified = verifyQuitTrace(readFileSync(file, 'utf8'), mark);
    } catch {
      mark('CLOCK signed-quit unavailable');
    }
  }
  if (!verified) throw Error('Incomplete launcher shutdown evidence');
}
