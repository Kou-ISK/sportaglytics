import { fileURLToPath } from 'node:url';

// The helper is imported by ux-review. Its scenario-level stack location is
// the caller, so report the helper's own frame independently on failure.
const stages = new Set([
  'initial-focus', 'row-one', 'range', 'outcomes', 'success', 'rate',
  'review-start', 'review-playback', 'review-ids', 'review-exit', 'review-cleanup',
  'playlist-close', 'playlist-create', 'playlist-load', 'playlist-ready',
  'add-focus', 'add-clips', 'playlist-focus', 'select-clip', 'save', 'saved-clips',
  'return-focus', 'row-two', 'zero-rate', 'row-three', 'no-scenes',
]);

export function scrumFailure(stage, error) {
  if (!stages.has(stage)) return null;
  const file = new URL('../e2e-scrum-rate-report.mjs', import.meta.url);
  const locations = [file.href + ':', fileURLToPath(file) + ':'];
  for (const frame of String(error?.stack ?? '').split('\n')) {
    if (!/^\s+at /.test(frame)) continue;
    for (const location of locations) {
      const index = frame.lastIndexOf(location);
      if (index < 0) continue;
      const match = /^([1-9]\d{0,3}):\d+\)?$/.exec(frame.slice(index + location.length));
      if (match) return `FAIL scrum-${stage} line=${match[1]}`;
    }
  }
  return `FAIL scrum-${stage} line=unknown`;
}

// Never forward a child line verbatim, even from the private descriptor.
export function scrumCheckpoint(output) {
  for (const line of String(output ?? '').split(/\r?\n/).reverse()) {
    const match = /^FAIL scrum-([a-z-]+) line=(unknown|[1-9]\d{0,3})$/.exec(line);
    if (match && stages.has(match[1])) return `scrum-${match[1]} line=${match[2]}`;
  }
  return null;
}
