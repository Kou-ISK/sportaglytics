// The release runner owns the public descriptor. Children only write to
// their private pipe, also used for the existing end-of-scenario reports.
import { writeSync } from 'node:fs';

export function mediaStep(step) {
  if (process.argv.includes('--report-media-steps')) {
    writeSync(3, 'MEDIA ' + step + '\n');
  }
}

export function mediaExit(line) {
  mediaStep(line.replace(/^CLOCK signed-exit /, 'exit='));
}

export function mediaFailure(error) {
  if (error?.code === 'ETIMEDOUT' || error?.name === 'TimeoutError')
    return 'timeout';
  if (error?.code === 'ERR_ASSERTION') return 'assertion';
  if (error?.code === 'ENOSPC') return 'disk-full';
  if (error?.code === 'EAGAIN') return 'spawn-busy';
  return 'error';
}

// Playwright page.evaluate has no default timeout. A rejected observation
// must not prevent cleanup or make a later response count as a pass.
export async function withinStep(task, milliseconds = 30_000) {
  const start = performance.now();
  const expired = () =>
    Object.assign(Error('Media step expired'), { code: 'ETIMEDOUT' });
  let timer;
  try {
    const value = await Promise.race([
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(expired()), milliseconds);
      }),
      task(),
    ]);
    if (performance.now() - start >= milliseconds) throw expired();
    return value;
  } finally {
    clearTimeout(timer);
  }
}

// An unresponsive Main must not strand a failed Playlist check before Quit.
// A cleanup-only failure still fails the test. Preserve any earlier cause.
export async function restoreDialogs(handle, failed) {
  try {
    await withinStep(async () => {
      await handle.evaluate((restore) => restore());
      await handle.dispose();
    }, 5000);
  } catch (error) {
    mediaStep('shutdown-failed');
    if (!failed) throw error;
  }
}
