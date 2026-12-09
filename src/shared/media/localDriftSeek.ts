// A small, already-buffered correction is not a stalled source. Give the
// secondary decoder a few frames before it can hold the whole package clock.
const LOCAL_CORRECTION_GRACE_MS = 80;
const MAX_LOCAL_CORRECTION_SECONDS = 0.3;
const corrections = new WeakMap<
  HTMLVideoElement,
  {
    source: string;
    time: number;
    expiresAt: number;
  }
>();

export const clearLocalDriftSeek = (video: HTMLVideoElement): void => {
  corrections.delete(video);
};

export const noteLocalDriftSeek = (
  video: HTMLVideoElement,
  time: number,
): void => {
  clearLocalDriftSeek(video);
  if (
    !video.currentSrc.startsWith('file:') ||
    video.paused ||
    video.ended ||
    video.seeking ||
    video.error ||
    video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ||
    !Number.isFinite(time) ||
    Math.abs(video.currentTime - time) > MAX_LOCAL_CORRECTION_SECONDS
  )
    return;
  const buffered = video.buffered;
  for (let i = 0; i < buffered.length; ++i) {
    if (
      buffered.start(i) <= Math.min(video.currentTime, time) &&
      buffered.end(i) >= Math.max(video.currentTime, time) + 0.08
    ) {
      corrections.set(video, {
        source: video.currentSrc,
        time,
        expiresAt: performance.now() + LOCAL_CORRECTION_GRACE_MS,
      });
      return;
    }
  }
};

export const isRecentLocalDriftSeek = (
  video: HTMLVideoElement,
  source: string,
  activeTime: number,
): boolean => {
  const marker = corrections.get(video);
  return (
    !!marker &&
    marker.source === source &&
    marker.source === video.currentSrc &&
    !video.paused &&
    !video.ended &&
    !video.error &&
    performance.now() < marker.expiresAt &&
    Math.abs(activeTime - marker.time) <= MAX_LOCAL_CORRECTION_SECONDS
  );
};

/** A completed buffered correction can outlive the render that requested a hold. */
export function hasSettledLocalDriftSeek(video: HTMLVideoElement, source: string, activeTime: number): boolean {
  const marker = corrections.get(video);
  return !!marker && marker.source === source && source === video.currentSrc &&
    !video.paused && !video.seeking && !video.ended && !video.error &&
    video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA &&
    Math.abs(activeTime - marker.time) <= MAX_LOCAL_CORRECTION_SECONDS &&
    Math.abs(video.currentTime - activeTime) <= MAX_LOCAL_CORRECTION_SECONDS;
}
