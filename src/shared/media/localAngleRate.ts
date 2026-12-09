// Brief decoder-start skew between running local angles is continuous motion.
// A seek here would discard buffered frames and can stop the master as well.
const adjusted = new WeakMap<
  HTMLVideoElement,
  { base: number; applied: number }
>();

export function restoreLocalAngleRate(video: HTMLVideoElement, base?: number) {
  const prior = adjusted.get(video);
  if (!prior) return;
  adjusted.delete(video);
  if (video.playbackRate === prior.applied)
    video.playbackRate = base ?? prior.base;
}

export function followDecodedPrimary(
  video: HTMLVideoElement,
  target: number,
  base: number,
): boolean {
  const drift = target - video.currentTime;
  // Discontinuous placement, user seeks, unbuffered media and audible tracks
  // retain the ordinary placement/transport path.
  if (
    !video.muted ||
    video.paused ||
    video.ended ||
    video.seeking ||
    video.error ||
    !Number.isFinite(drift) ||
    !(base >= 0.25 && base <= 4) ||
    Math.abs(drift) > base ||
    video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA
  ) {
    restoreLocalAngleRate(video, base);
    return false;
  }
  const ranges = video.buffered;
  let covered = false;
  for (let i = 0; i < ranges.length; i++) {
    if (
      ranges.start(i) <= Math.min(target, video.currentTime) &&
      ranges.end(i) >= Math.max(target, video.currentTime)
    ) {
      covered = true;
      break;
    }
  }
  if (!covered) {
    restoreLocalAngleRate(video, base);
    return false;
  }
  // Ignore sub-frame jitter. Converge over about one second of real time,
  // with a bounded speed difference on this muted secondary only.
  if (Math.abs(drift) < 0.035) {
    restoreLocalAngleRate(video, base);
    return true;
  }
  const adjustment =
    Math.round(100 * Math.min(0.25, Math.max(-0.25, drift / base))) / 100;
  const applied = base * (1 + adjustment);
  if (video.playbackRate !== applied) video.playbackRate = applied;
  adjusted.set(video, { base, applied: video.playbackRate });
  return true;
}
