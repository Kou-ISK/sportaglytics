// Only the entry line and a bounded line in a registered helper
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
    const helpers = {
      'e2e-label-mode-removal.mjs': [
        'link-editing', 'report-packages', 'report-playlist', 'report-return',
        'report-authoring', 'filtered-report', 'report-metrics', 'native-instance-counts',
      ],
      'e2e-export-menu.mjs': ['organizer-rows', 'playlist-sorter', 'fractional-clip-export'],
      'e2e-ux-review.mjs': ['open-file-once', 'front-timeline-matrix'],
      'e2e-multi-clip-playback.mjs': ['playback-interactions'],
    }[basename(file)] ?? [];
    // Report the first registered frame on the stack. An outer package
    // helper otherwise hides the operation that failed inside the Playlist.
    let name;
    for (const frame of frames) {
      name = helpers.find(key =>
        firstLine([frame], join(dirname(file), 'e2e-' + key + '.mjs')));
      if (name) break;
    }
    const path = name && join(dirname(file), 'e2e-' + name + '.mjs');
    const helper = path && firstLine(frames, path);
    // The call site distinguishes link change, lookup and note checks
    // even when the first frame is a shared assertion. No error text.
    const caller = helper &&
      firstLine(frames, path, 1);
    const detail = helper ? ':' + name + ':' + helper + (caller ? ':' + caller : '') : '';
    writeSync(4, entry + detail);
  } catch {
    // A missing descriptor or unreadable stack must not mask the original error.
  }
});
