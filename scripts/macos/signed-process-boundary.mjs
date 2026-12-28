import { spawnSync } from 'node:child_process';

// Query only executable mappings on this particular temporary file system.
// No command line, filename, PID, command output or exception is logged.
export function mappedProcesses(mount, run = spawnSync) {
  const sample = run(
    '/usr/sbin/lsof',
    ['-nP', '-t', '-a', '-d', 'txt', '+f', '--', mount],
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
export function imageObservers(mount, pid, mark, read = mappedProcesses) {
  let known = false;
  return (phase) => {
    const start = performance.now();
    let count;
    try {
      const observed = read(mount);
      if (phase === 'active') known = observed?.has(pid) === true;
      if (known && observed) count = observed.size;
    } catch {
      /* A diagnostic failure is not evidence of an empty mount. */
    }
    const name = ['active', 'closed', 'scenarios'].includes(phase)
      ? phase
      : 'unknown';
    mark(
      'CLOCK signed-image ' +
        name +
        ' mapped=' +
        (count ?? 'na') +
        ' ms=' +
        Math.round(performance.now() - start),
    );
  };
}

// Never let a swallowed Playwright disconnect stand in for a successful
// Electron shutdown. The close request and OS exit are independent.
export async function finishDesktop(application, close, mark = () => {}) {
  const child = application.process();
  const start = performance.now();
  const exited = () => child.exitCode != null || child.signalCode != null;
  let exitAt = exited() ? start : undefined;
  const note = () => {
    exitAt = performance.now();
  };
  child.once('exit', note);
  try {
    await close();
    if (!exited()) {
      await new Promise((resolve, reject) => {
        const done = () => {
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(() => {
          child.off('exit', done);
          reject(Error('Desktop process did not exit after close'));
        }, 5000);
        child.once('exit', done);
      });
    }
    if (child.exitCode !== 0 || child.signalCode != null)
      throw Error('Desktop process exited abnormally');
  } finally {
    child.off('exit', note);
    const status = !exited()
      ? 'pending'
      : child.exitCode === 0 && child.signalCode == null
        ? 'clean'
        : 'abnormal';
    mark(
      'CLOCK signed-exit ' +
        status +
        ' ms=' +
        (exitAt === undefined ? 'na' : Math.round(exitAt - start)),
    );
  }
}
