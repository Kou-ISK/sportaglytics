// Observe failures without intercepting the exception or changing the exit code.
// Only the line number in this scenario's own script may leave the private log.
import { writeSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const file = process.argv[1];
const locations = [file + ':', pathToFileURL(file).href + ':'];
process.once('uncaughtExceptionMonitor', (error) => {
  try {
    for (const frame of String(error?.stack ?? '').split('\n')) {
      if (!/^\s+at /.test(frame)) continue;
      for (const location of locations) {
        const index = frame.lastIndexOf(location);
        if (index < 0) continue;
        const match = /^([1-9]\d{0,3}):\d+\)?$/.exec(frame.slice(index + location.length));
        if (!match) continue;
        writeSync(4, match[1]);
        return;
      }
    }
  } catch {
    // A missing descriptor or unreadable stack must not mask the original error.
  }
});
