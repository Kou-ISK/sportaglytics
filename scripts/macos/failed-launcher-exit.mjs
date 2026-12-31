import { spawnSync } from 'node:child_process';
import { quitSample } from './signed-exit-observer.mjs';

// Node emits exit when it reaps the process, but Playwright 1.61's
// processLauncher calls onExit on close, after stdio closes. A descendant
// can hold a pipe open. Observe both; never assume a missing close means
// that the app is running, or a disconnected debugger means it has exited.
export function osExitState(child, read = spawnSync) {
  if (child.exitCode != null || child.signalCode != null) return 'reaped';
  if (!Number.isSafeInteger(child.pid) || child.pid < 1) return 'unknown';
  try {
    const result = read(
      '/bin/ps',
      ['-p', String(child.pid), '-o', 'ppid=', '-o', 'stat=', '-o', 'time='],
      {
        encoding: 'utf8',
        timeout: 600,
        maxBuffer: 512,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    if (result.error || result.signal || result.stderr?.trim())
      return 'unknown';
    if (result.status === 1 && !result.stdout?.trim()) return 'not-listed';
    if (result.status !== 0) return 'unknown';
    const entry = /^(\d+)\s+(.+)$/.exec(result.stdout.trim());
    if (entry && Number(entry[1]) === process.pid) return quitSample(entry[2]);
  } catch {
    // Inability to inspect is never proof of exit.
  }
  return 'unknown';
}

const pipe = (stream) =>
  !stream
    ? 'unknown'
    : stream.closed
      ? 'closed'
      : stream.readableEnded
        ? 'ended'
        : 'pending';

export function failureSnapshot(child, closed, mark) {
  const stdout = pipe(child.stdout);
  const stderr = pipe(child.stderr);
  const state = osExitState(child);
  mark(
    'CLOCK signed-failure os=' +
      state +
      ' childClose=' +
      Number(closed) +
      ' stdout=' +
      stdout +
      ' stderr=' +
      stderr,
  );
}

// Only called on the failure path, after the gate result is irrevocable.
// Wait for the original child, not its pipes. Do not race profile removal
// and image detach with delivery of the cleanup signal.
export async function reapFailedLauncher(child, mark) {
  if (child.exitCode != null || child.signalCode != null) return;
  const start = performance.now();
  let timer;
  let notice;
  const done = new Promise((resolve) => {
    notice = () => resolve(true);
    child.once('exit', notice);
    timer = setTimeout(() => resolve(false), 1500);
  });
  try {
    const sent = child.kill('SIGKILL');
    const reaped = await done;
    mark(
      'CLOCK signed-reap sent=' +
        Number(sent === true) +
        ' reaped=' +
        Number(reaped) +
        ' ms=' +
        Math.round(performance.now() - start),
    );
  } finally {
    clearTimeout(timer);
    child.off('exit', notice);
  }
}
