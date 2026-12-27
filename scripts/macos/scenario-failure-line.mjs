// Only the entry line and a bounded line in the registered link helper
// may leave the private log. Keep the original uncaught error and exit code.
import { writeSync } from 'node:fs';
import { basename, join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const file = process.argv[1];
function firstLine(stack, path, skip = 0) {
  const locations = [path + ':', pathToFileURL(path).href + ':'];
  for (const frame of stack) {
    if (!/^\s+at /.test(frame)) continue;
    for (const location of locations) {
      const index = frame.lastIndexOf(location);
      if (index < 0) continue;
      const match = /^([1-9]\d{0,3}):\d+\)?$/.exec(frame.slice(index + location.length));
      if (!match) continue;
      if (skip === 0) return match[1];
      skip--;
      break;
    }
  }
}
process.once('uncaughtExceptionMonitor', (error) => {
  try {
    const frames = String(error?.stack ?? '').split('\n');
    const entry = firstLine(frames, file);
    if (!entry) return;
    const helper = basename(file) === 'e2e-label-mode-removal.mjs' &&
      firstLine(frames, join(dirname(file), 'e2e-link-editing.mjs'));
    // The call site distinguishes link change, lookup and note checks
    // even when the first frame is a shared assertion. No error text.
    const caller = helper &&
      firstLine(frames, join(dirname(file), 'e2e-link-editing.mjs'), 1);
    const detail = helper ? ':link-editing:' + helper + (caller ? ':' + caller : '') : '';
    writeSync(4, entry + detail);
  } catch {
    // A missing descriptor or unreadable stack must not mask the original error.
  }
});
