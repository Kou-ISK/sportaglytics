import {
  resolveMediaTime,
  type MediaTimeline,
} from '../../../shared/media/mediaTimeline';

// Every boundary is measured on the package clock. A missing clip represents
// elapsed package time, not permission to play the preceding or next image.
export function reportSpan(angle: MediaTimeline, start: number, end: number) {
  if (
    !(
      Number.isFinite(start) &&
      Number.isFinite(end) &&
      start >= 0 &&
      end > start
    )
  )
    return;
  const t = start + angle.offsetSeconds;
  // Snap floating point noise only at a stored boundary.
  let lo = 0,
    hi = angle.clips.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (angle.clips[mid].timelineStartSeconds < t - 1e-8) lo = mid + 1;
    else hi = mid;
  }
  const next = angle.clips[lo];
  const atBoundary = next && Math.abs(next.timelineStartSeconds - t) < 1e-8;
  const active = resolveMediaTime(angle, start);
  const selected = atBoundary ? next : active?.clip;
  if (selected) {
    const sourceTime = atBoundary ? 0 : t - selected.timelineStartSeconds;
    const available = (selected.durationSeconds ?? Infinity) - sourceTime;
    if (available > 1e-8) {
      return {
        start,
        end: Math.min(
          end,
          selected.timelineStartSeconds +
            (selected.durationSeconds ?? Infinity) -
            angle.offsetSeconds,
        ),
        source: selected.source,
        sourceTime,
      };
    }
  }
  const until = next ? next.timelineStartSeconds - angle.offsetSeconds : end;
  return { start, end: Math.min(end, until), source: null, sourceTime: 0 };
}
