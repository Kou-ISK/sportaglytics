// A small, already-buffered correction is not a stalled source. Give the
// secondary decoder a few frames before it can hold the whole package clock.
const LOCAL_CORRECTION_GRACE_MS = 80;
const MAX_LOCAL_CORRECTION_SECONDS = 0.3;
// The normal drift controller can make its next correction after 250 ms.
const MAX_DECODE_OBSERVATION_MS = 250;
const corrections = new WeakMap<
  HTMLVideoElement,
  {
    source: string;
    time: number;
    startedAt: number;
    lastProgressAt: number;
    frames: number | undefined;
    playedTime: number;
    stalled: boolean;
  }
>();

function bufferedAcross(video: HTMLVideoElement, from: number, to: number): boolean {
  const buffered = video.buffered;
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= Math.min(from, to) &&
        buffered.end(i) >= Math.max(from, to) + 0.08) return true;
  }
  return false;
}

function decodedFrames(video: HTMLVideoElement): number | undefined {
  const quality = video.getVideoPlaybackQuality?.();
  if (!quality) return undefined;
  const frames = quality.totalVideoFrames - quality.droppedVideoFrames;
  return Number.isFinite(frames) && frames >= 0 ? frames : undefined;
}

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
  if (!bufferedAcross(video, video.currentTime, time)) return;
  const now = performance.now();
  corrections.set(video, {
    source: video.currentSrc,
    time,
    startedAt: now,
    lastProgressAt: now,
    frames: decodedFrames(video),
    playedTime: time,
    stalled: false,
  });
};

export const isRecentLocalDriftSeek = (
  video: HTMLVideoElement,
  source: string,
  activeTime: number,
): boolean => {
  const marker = corrections.get(video);
  if (!marker || marker.stalled || marker.source !== source ||
      marker.source !== video.currentSrc || video.paused || video.ended ||
      video.error || !Number.isFinite(activeTime) ||
      Math.abs(activeTime - marker.time) > MAX_LOCAL_CORRECTION_SECONDS) return false;

  const now = performance.now();
  if (now - marker.startedAt >= MAX_DECODE_OBSERVATION_MS ||
      !bufferedAcross(video, marker.time, activeTime)) {
    marker.stalled = true;
    return false;
  }
  // A buffered long-GOP seek can still be decoding its reference frames.
  // Setting currentTime immediately moves to the target, so count playback
  // time only after seeking ends and it has advanced beyond that target.
  const frames = decodedFrames(video);
  const frameProgress = frames !== undefined && marker.frames !== undefined && frames > marker.frames;
  const clockProgress = !video.seeking && video.currentTime > marker.playedTime;
  if (frameProgress || clockProgress) marker.lastProgressAt = now;
  marker.frames = frames;
  if (clockProgress) marker.playedTime = video.currentTime;
  if (now - marker.lastProgressAt < LOCAL_CORRECTION_GRACE_MS) return true;
  marker.stalled = true;
  return false;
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
