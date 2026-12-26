import { decodedVideoFrames } from './decodedVideoFrames';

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

/**
 * A correction just beyond the marker limit can still land within the
 * ordinary precise-seek tolerance. Leave 2ms for sampling/rounding and
 * require the full path to the original target to be buffered. Never
 * split a larger correction into repeated smaller seeks.
 */
export function boundedLocalForwardTarget(
  video: HTMLVideoElement,
  position: number,
  committed: number,
  projected: number,
  runningTolerance: number,
): number {
  if (committed - position <= MAX_LOCAL_CORRECTION_SECONDS) return committed;
  const current = video.currentTime;
  const start = Math.min(current, position);
  const target = start + MAX_LOCAL_CORRECTION_SECONDS - 0.002;
  const aligned =
    Math.abs(current - position) <= 0.015 &&
    committed - target <= 0.015 &&
    projected >= committed &&
    projected - target < runningTolerance;
  return aligned &&
    video.playbackRate === 1 && !video.paused && !video.ended && !video.seeking &&
    !video.error && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA &&
    bufferedAcross(video, start, projected)
    ? target
    : committed;
}

/** Recheck a late renderer target only when both clocks already agree on
 * a small, fully buffered forward move. The projected clock never drives it. */
export function canCatchUpLocalSecondary(
  video: HTMLVideoElement,
  position: number,
  committed: number,
  projected: number,
  tolerance: number,
): boolean {
  return (
    committed - position > tolerance &&
    committed - position <= MAX_LOCAL_CORRECTION_SECONDS &&
    projected >= committed && projected - committed <= 0.015 &&
    Math.abs(video.currentTime - position) <= 0.015 &&
    committed - video.currentTime <= MAX_LOCAL_CORRECTION_SECONDS &&
    video.playbackRate === 1 && !video.paused && !video.ended &&
    !video.error && !video.seeking && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA &&
    bufferedAcross(video, Math.min(position, video.currentTime), projected)
  );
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
    frames: decodedVideoFrames(video),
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
  const frames = decodedVideoFrames(video);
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
