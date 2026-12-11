// A small, already-buffered correction is not a stalled source. Give the
// secondary decoder a few frames before it can hold the whole package clock.
const LOCAL_CORRECTION_GRACE_MS = 80;
const MAX_LOCAL_CORRECTION_SECONDS = 0.3;
// The normal drift controller can make its next correction after 250 ms.
const MAX_DECODE_OBSERVATION_MS = 250;
// Half a second at 1.5x can recover up to 250 ms of decode time on the
// muted secondary. Only a completed bounded seek can arm this correction.
const CATCH_UP_RATE = 1.5;
const CATCH_UP_MS = 500;
const corrections = new WeakMap<
  HTMLVideoElement,
  {
    source: string;
    landing: number;
    packageTarget: number;
    startedAt: number;
    lastProgressAt: number;
    frames: number | undefined;
    playedTime: number;
    stalled: boolean;
    canCatchUp: boolean;
    restoreRate?: () => void;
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
  corrections.get(video)?.restoreRate?.();
  corrections.delete(video);
};

/** Return the seek position and record its existing decoder-observation budget. */
export const noteLocalDriftSeek = (
  video: HTMLVideoElement,
  time: number,
  allowPartialStep = false,
): number => {
  clearLocalDriftSeek(video);
  if (
    !video.currentSrc.startsWith('file:') ||
    video.paused ||
    video.ended ||
    video.seeking ||
    video.error ||
    video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ||
    !Number.isFinite(time)
  )
    return time;
  const position = video.currentTime;
  if (!bufferedAcross(video, position, time)) return time;
  let target = time;
  const delta = time - position;
  if (allowPartialStep && delta > MAX_LOCAL_CORRECTION_SECONDS &&
      delta < 2 * MAX_LOCAL_CORRECTION_SECONDS) {
    // Leave one millisecond inside the decoder's step limit. The next
    // ordinary clock sample will measure the remaining lag after decoding.
    target = position + MAX_LOCAL_CORRECTION_SECONDS - 0.001;
  }
  if (Math.abs(target - position) > MAX_LOCAL_CORRECTION_SECONDS) return time;
  const now = performance.now();
  corrections.set(video, {
    source: video.currentSrc,
    landing: target,
    // The common clock advances from the requested position even when the
    // secondary lands at an intermediate frame.
    packageTarget: time,
    startedAt: now,
    lastProgressAt: now,
    frames: decodedFrames(video),
    playedTime: target,
    stalled: false,
    canCatchUp: allowPartialStep && delta > 0,
  });
  return target;
};

/** Recover the time spent decoding a bounded seek on a running muted file. */
export function catchUpAfterLocalSeek(video: HTMLVideoElement, packageTime: number): boolean {
  const marker = corrections.get(video);
  if (!marker?.canCatchUp) return false;
  const lag = packageTime - video.currentTime;
  if (marker.source !== video.currentSrc || !video.muted || video.paused ||
      video.ended || video.error || marker.stalled ||
      performance.now() - marker.startedAt >= MAX_DECODE_OBSERVATION_MS + CATCH_UP_MS ||
      lag <= 0.075 || lag > MAX_LOCAL_CORRECTION_SECONDS ||
      !bufferedAcross(video, video.currentTime, packageTime)) {
    marker.restoreRate?.();
    return false;
  }
  if (video.seeking || video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
    marker.restoreRate?.();
    return false;
  }
  if (marker.restoreRate) return video.playbackRate === CATCH_UP_RATE;
  if (video.playbackRate !== 1) return false;

  // Seeking again for the residual can spend another decoder interval on
  // the same lag. Let this decoder advance while the primary stays at 1x.
  const restore = (): void => {
    clearTimeout(timer);
    video.removeEventListener('pause', restore);
    video.removeEventListener('volumechange', onVolume);
    marker.restoreRate = undefined;
    marker.canCatchUp = false;
    if (video.playbackRate === CATCH_UP_RATE) video.playbackRate = 1;
  };
  const onVolume = (): void => { if (!video.muted) restore(); };
  const timer = setTimeout(restore, CATCH_UP_MS);
  marker.restoreRate = restore;
  video.addEventListener('pause', restore);
  video.addEventListener('volumechange', onVolume);
  video.playbackRate = CATCH_UP_RATE;
  return true;
}

export const isRecentLocalDriftSeek = (
  video: HTMLVideoElement,
  source: string,
  activeTime: number,
): boolean => {
  const marker = corrections.get(video);
  if (!marker || marker.stalled || marker.source !== source ||
      marker.source !== video.currentSrc || video.paused || video.ended ||
      video.error || !Number.isFinite(activeTime) ||
      Math.abs(activeTime - marker.packageTarget) > MAX_LOCAL_CORRECTION_SECONDS) return false;

  const now = performance.now();
  if (now - marker.startedAt >= MAX_DECODE_OBSERVATION_MS ||
      !bufferedAcross(video, marker.landing, activeTime)) {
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
    Math.abs(activeTime - marker.packageTarget) <= MAX_LOCAL_CORRECTION_SECONDS &&
    Math.abs(video.currentTime - activeTime) <= MAX_LOCAL_CORRECTION_SECONDS;
}
