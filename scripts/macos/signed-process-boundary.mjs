import {
  failureSnapshot,
  reapFailedLauncher,
} from './failed-launcher-exit.mjs';
import { observeWait } from './launcher-wait.mjs';
import { spawnSync } from 'node:child_process';

// Query only executable mappings on this particular temporary file system.
// No command line, filename, PID, command output or exception is logged.
export function mappedProcesses(mount, run = spawnSync) {
  const sample = run(
    '/usr/sbin/lsof',
    ['-nP', '-t', '+w', '-a', '-d', 'txt', '+f', '--', mount],
    {
      encoding: 'utf8',
      timeout: 2000,
      maxBuffer: 65536,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  if (sample.error || sample.signal || sample.stderr?.trim()) return;
  if (sample.status === 1 && !sample.stdout?.trim()) return new Set();
  if (sample.status !== 0 || !sample.stdout) return;
  const lines = sample.stdout.trim().split(/\r?\n/);
  if (lines.some((n) => !/^\d{1,9}$/.test(n))) return;
  return new Set(lines.map(Number));
}

// Absence is meaningful only if the exact signed executable was visible
// to the OS tool before close. Do not terminate or change other processes.
export function imageObservers(mount, pid, mark, read = mappedProcesses, launcher) {
  let known = false;
  return (phase, child) => {
    const start = performance.now();
    let count, parent;
    try {
      const observed = read(mount);
      if (phase === 'active') known = observed?.has(pid) === true;
      if (known && observed) {
        count = observed.size;
        parent = Number(observed.has(pid));
      }
    } catch {
      /* A diagnostic failure is not evidence of an empty mount. */
    }
    const name = [
      'active',
      'closed',
      'scenarios',
      'deadline',
      'rejected',
      'failed',
    ].includes(phase)
      ? phase
      : 'unknown';
    mark(
      'CLOCK signed-image ' +
        name +
        ' mapped=' +
        (count ?? 'na') +
        (name === 'deadline' || name === 'rejected' || name === 'failed'
          ? ' parent=' + (parent ?? 'na')
          : '') +
        ' ms=' +
        Math.round(performance.now() - start),
    );
    if (phase === 'deadline' && parent === 1 && launcher && child === launcher &&
        child.pid === pid && process.platform === 'darwin') {
      return observeWait(child).then((summary) => mark('CLOCK signed-wait ' + summary));
    }
    return count;
  };
}

// Never let a swallowed Playwright disconnect stand in for a successful
// Electron shutdown. The close request and OS exit are independent.
export async function finishDesktop(
  application,
  close,
  mark = () => {},
  signed = false,
  probe,
  onFailure,
) {
  const child = application.process();
  const start = performance.now();
  const exited = () => child.exitCode != null || child.signalCode != null;
  let childClosed = false;
  const onClose = () => {
    childClosed = true;
  };
  if (signed) child.once('close', onClose);
  let failure;
  let rejected = false;
  let timedOut = false;
  let exitAt;
  let timer;
  let onExit;
  let request = 'pending';
  const exit = new Promise((resolve) => {
    onExit = () => {
      exitAt = performance.now();
      resolve();
    };
    if (exited()) onExit();
    else child.once('exit', onExit);
  });
  try {
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        reject(Error('Desktop shutdown timed out'));
      }, 5000);
    });
    const transport = (async () => {
      try {
        await close();
        request = 'done';
      } catch {
        request = 'failed';
        throw Error('Desktop shutdown request failed');
      }
    })();
    await Promise.race([Promise.all([transport, exit]), deadline]);
    // The event loop can deliver a queued close before an overdue timer.
    if (performance.now() - start >= 5000) {
      timedOut = true;
      throw Error('Desktop shutdown timed out');
    }
    if (child.exitCode !== 0 || child.signalCode != null)
      throw Error('Desktop process exited abnormally');
  } catch (error) {
    rejected = true;
    failure = error;
  } finally {
    clearTimeout(timer);
    child.off('exit', onExit);
    const status = !exited()
      ? 'pending'
      : child.exitCode === 0 && child.signalCode == null
        ? 'clean'
        : 'abnormal';
    mark(
      'CLOCK signed-exit ' +
        status +
        ' request=' +
        request +
        ' ms=' +
        (exitAt === undefined ? 'na' : Math.round(exitAt - start)),
    );
    if (signed) child.off('close', onClose);
  }
  if (!rejected) return;
  // Freeze the exit / request verdict before observations or cleanup
  // can change either state. Even a clean late exit remains a failure.
  if (signed && Number.isSafeInteger(child.pid) && child.pid > 0) {
    let observation;
    try {
      try {
        onFailure?.();
      } catch {
        mark('FAIL signed-transport-snapshot');
      }
      failureSnapshot(child, childClosed, mark);
      observation = probe?.(timedOut ? 'deadline' : 'rejected', child);
      if (observation?.then) {
        // After identity checks, keep the existing 2.2s for observation.
        // Keep processing child/pipe/driver events while the OS samples it.
        let limit;
        try {
          await Promise.race([observation, new Promise(resolve => {
            limit = setTimeout(resolve, 2200);
          })]);
        } finally {
          clearTimeout(limit);
        }
      }
    } catch {
      mark('FAIL signed-failure-snapshot');
    } finally {
      try {
        await reapFailedLauncher(child, mark);
      } catch {
        mark('FAIL signed-reap');
      }
      if (observation?.then)
        await observation.catch(() => mark('FAIL signed-wait'));
    }
  } else if (!exited()) child.kill('SIGKILL');
  throw failure;
}

// Playwright's ElectronApplication.close() requests app.quit() and also
// waits for its own transport. Require the independent close event and OS
// exit too, including when either was observed before the method returned.
export async function closeScenarioDesktop(application, mark) {
  let observed;
  try {
    await finishDesktop(
      application,
      async () => {
        const closed = new Promise((resolve) => {
          observed = resolve;
          application.once('close', observed);
        });
        await Promise.all([closed, application.close()]);
      },
      mark,
      true,
    );
  } finally {
    if (observed) application.off('close', observed);
  }
}
