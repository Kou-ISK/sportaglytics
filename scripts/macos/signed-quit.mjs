import { observeDriver } from './launcher-driver.mjs';
import { watchExit } from './signed-exit-observer.mjs';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { finishDesktop } from './signed-process-boundary.mjs';

// Serialized into the isolated launcher's main process. Playwright's close
// handler catches errors evaluating app.quit() and then awaits process exit.
// Observe actual delivery independently of the automation driver's return value.
export function armLauncherQuit({ app, BrowserWindow, globalShortcut }, file) {
  const fs = process.getBuiltinModule('fs');
  const start = performance.now();
  const windows = BrowserWindow.getAllWindows();
  if (windows.length !== 1) throw Error('Expected just the launcher');
  // Capture only counts, in the same writes as the original trace. Do not
  // expose resource names, paths, PIDs or arguments. This observes Node work
  // only. Chromium helpers and native threads need separate OS evidence.
  const resources = () => {
    try {
      const work = process.getActiveResourcesInfo();
      const fsWork = work.filter((name) => name.startsWith('FSReq')).length;
      const helpers = work.filter((name) => name === 'ProcessWrap').length;
      let playlist = '';
      try {
        const held = globalShortcut.isRegistered('CmdOrCtrl+Shift+P');
        if (typeof held === 'boolean') playlist = ' playlist=' + Number(held);
      } catch {
        // Older controls may not expose this observation.
      }
      return ' fs=' + fsWork + ' helpers=' + helpers + playlist;
    } catch {
      return '';
    }
  };
  fs.writeFileSync(file, 'accepted 0' + resources() + '\n', { flag: 'wx' });
  const record = (phase) =>
    fs.appendFileSync(
      file,
      phase +
        ' ' +
        Math.round(performance.now() - start) +
        (phase === 'quit' ? resources() : '') +
        '\n',
    );
  for (const phase of ['before-quit', 'will-quit']) {
    app.on(phase, (event) =>
      record(phase + (event.defaultPrevented ? '-held' : '')),
    );
  }
  windows[0].once('closed', () => record('closed'));
  app.once('quit', (_event, code) => record(code === 0 ? 'quit' : 'abnormal'));
  app.prependOnceListener('before-quit', () => record('requested'));
  // Identify the driver within this existing, time-bounded evaluation.
  try {
    const endpoint = new URL(process.getBuiltinModule('node:inspector').url());
    if (endpoint.hostname === '127.0.0.1')
      return { armed: true, port: Number(endpoint.port) };
  } catch {
    // No socket match is diagnostic-only.
  }
  return { armed: true };
}

export function verifyQuitTrace(trace, mark) {
  const phases = [];
  for (const line of trace.trimEnd().split('\n')) {
    const match =
      /^(accepted|requested|before-quit(?:-held)?|closed|will-quit(?:-held)?|quit|abnormal) (\d{1,6})(?: fs=(\d{1,6}) helpers=(\d{1,6})(?: playlist=([01]))?)?$/.exec(
        line,
      );
    if (!match || phases.length >= 24) return false;
    if (match[3] !== undefined) {
      if (match[1] !== 'accepted' && match[1] !== 'quit') return false;
      mark(
        'CLOCK signed-work ' +
          match[1] +
          ' fs=' +
          match[3] +
          ' helpers=' +
          match[4] +
          (match[5] ? ' playlist=' + match[5] : ''),
      );
    }
    phases.push(match[1]);
    mark('CLOCK signed-quit ' + match[1] + ' ms=' + match[2]);
  }
  return (
    phases.join(' ') ===
    'accepted requested before-quit-held before-quit closed will-quit quit'
  );
}

export async function quitLauncher(application, profile, mark, probe) {
  const file = join(profile, 'signed-quit.trace');
  let verified = false;
  let command = 'unarmed';
  const observer = watchExit(application, mark);
  let finishDriver = () => 'unknown';
  try {
    await finishDesktop(
      application,
      async () => {
        const response = await application.evaluate(armLauncherQuit, file);
        if (response?.armed !== true)
          throw Error('Launcher did not acknowledge observer setup');
        finishDriver = observeDriver(application, mark, response.port);
        observer.accepted();
        // The public driver close issues app.quit() once AND releases its
        // inspector. Do not rely on a line arriving on stderr to detach it.
        const closed = once(application, 'close');
        command = 'pending';
        // A resolved close call, the application event and OS exit are
        // different observations. Capture these before any cleanup signal.
        const request = (async () => {
          try {
            await application.close();
            command = 'resolved';
          } catch {
            command = 'rejected';
            throw Error('Launcher close rejected');
          }
        })();
        await Promise.all([request, closed]);
      },
      mark,
      true,
      probe,
      () => {
        mark('CLOCK signed-driver peer-at-failure=' + (finishDriver.peer?.() ?? 'unknown'));
        mark(
          'CLOCK signed-transport command=' +
            command +
            ' event=' +
            Number(observer.closed()) +
            ' driver=' +
            (finishDriver.state?.() ?? 'unknown'),
        );
      },
    );
  } finally {
    observer.stop();
    mark('CLOCK signed-driver end state=' + finishDriver());
    // Preserve the original failure. Never forward paths or exception text.
    try {
      verified = verifyQuitTrace(readFileSync(file, 'utf8'), mark);
    } catch {
      mark('CLOCK signed-quit unavailable');
    }
  }
  if (!verified) throw Error('Incomplete launcher shutdown evidence');
}
