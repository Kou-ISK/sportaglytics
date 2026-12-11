import { hasSettledLocalDriftSeek, isRecentLocalDriftSeek } from '../../../../shared/media/localDriftSeek';
import { formatSource } from '../../../../shared/media/videoSource';
import type { PackageMediaAngle } from '../../../../types/package/media';
import type { VideoSyncData } from '../../../../types/video/sync';
import {
  getAngleOffset,
  resolveMediaTime,
} from '../../../../shared/media/mediaTimeline';
import { getRangePlaybackClock } from '../../shared/playbackRanges/rangePlaybackRegistry';
import { getVideoJsPlayer } from '../../shared/videojs/videoJsAdapter';

/** File playback waits for decode; gaps and capture MSE keep their own clock. */
export const isPackageMediaBuffering = (
  angles: PackageMediaAngle[],
  syncData: VideoSyncData | undefined,
  time: number,
): boolean =>
  angles.some((angle, index) => {
    const offsetSeconds = getAngleOffset(syncData, index);
    const active = resolveMediaTime(
      { clips: angle.clips, offsetSeconds },
      time,
    );
    if (!active) return false;
    const video = getVideoJsPlayer(`video_${index}`)
      ?.el?.()
      ?.querySelector('video');
    // YouTube has no native video element in our document.
    if (!(video instanceof HTMLVideoElement)) return false;
    const ranges = getRangePlaybackClock(video);
    if (ranges) {
      ranges.demand(active.sourceTime);
      // A requested fallback is not an original-return acknowledgement. The
      // transport holds the common clock until its binding is replaced/removed.
      return (
        !!ranges.failure ||
        !!video.error ||
        !ranges.isReady(active.sourceTime, video)
      );
    }
    if (video.ended || video.error) return false;
    // MSE readiness can depend on the clock reaching the next recorded clip,
    // including a gap or short audio tail. Preserve its existing append/edge
    // clock; a failed MSE source falling back to a local file still waits here.
    if (
      angle.playbackFormat === 'fragmented-mp4' &&
      (video.currentSrc || video.src).startsWith('blob:')
    )
      return false;
    const waiting =
      video.seeking || video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA;
    if (!waiting) return false;
    // Main-angle, preview-range, explicit seeks and genuinely unbuffered
    // sources still hold the common clock immediately.
    return !(
      index > 0 &&
      'sourceKind' in active.clip &&
      active.clip.sourceKind === 'local' &&
      isRecentLocalDriftSeek(
        video,
        formatSource(active.clip.source),
        active.sourceTime,
      )
    );
  });

const completeLocalClip = (angle: PackageMediaAngle): boolean =>
  angle.playbackFormat !== 'fragmented-mp4' &&
  angle.clips.length === 1 &&
  angle.clips[0].sourceKind === 'local' &&
  Number.isFinite(angle.clips[0].durationSeconds);

export const isSingleClipLocalGroup = (angles: PackageMediaAngle[]) =>
  angles.length > 1 && angles.every(completeLocalClip);

export const hasLocalPrimaryClock = (angles: PackageMediaAngle[]) =>
  isSingleClipLocalGroup(angles) ||
  (angles.length === 1 && completeLocalClip(angles[0]) &&
    angles[0].clips[0].timelineStartSeconds === 0 &&
    angles[0].clips[0].gapBeforeSeconds === 0);

/** The running master supplies the actual position in a complete local package. */
export function runningLocalPrimaryTime(
  angles: PackageMediaAngle[],
  sync: VideoSyncData | undefined,
  time: number,
): number | undefined {
  if (!hasLocalPrimaryClock(angles)) return undefined;
  const active = resolveMediaTime({ clips: angles[0].clips, offsetSeconds: getAngleOffset(sync, 0) }, time);
  const video = getVideoJsPlayer('video_0')?.el?.()?.querySelector('video');
  if (!active || !(video instanceof HTMLVideoElement) || video.paused || video.seeking || video.ended ||
      video.error || video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ||
      !video.currentSrc.startsWith('file:') || video.currentSrc !== formatSource(active.clip.source) ||
      getRangePlaybackClock(video) || !Number.isFinite(video.currentTime)) return undefined;
  return Math.min(active.globalEnd, video.currentTime - active.sourceTimeOffset);
}

/** Only a positively identified running and decoded local pair can release a stale hold. */
export function localAnglesReadyAtHold(
  angles: PackageMediaAngle[],
  sync: VideoSyncData | undefined,
  time: number,
): boolean {
  if (!isSingleClipLocalGroup(angles)) return false;
  let settledCorrection = false;
  const allReady = angles.every((angle, index) => {
    const active = resolveMediaTime({ clips: angle.clips, offsetSeconds: getAngleOffset(sync, index) }, time);
    const video = getVideoJsPlayer(`video_${index}`)?.el?.()?.querySelector('video');
    if (!active || !(video instanceof HTMLVideoElement) || video.paused || video.ended ||
        video.seeking || video.error || video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ||
        !video.currentSrc.startsWith('file:') || video.currentSrc !== formatSource(active.clip.source) ||
        getRangePlaybackClock(video)) return false;
    if (index > 0 && hasSettledLocalDriftSeek(video, video.currentSrc, active.sourceTime))
      settledCorrection = true;
    for (let i = 0; i < video.buffered.length; i++) {
      if (video.buffered.start(i) <= Math.min(video.currentTime, active.sourceTime) &&
          video.buffered.end(i) > Math.max(video.currentTime, active.sourceTime)) return true;
    }
    return false;
  });
  return allReady && settledCorrection;
}

/** Read actual local decoder progress within a single measured clock interval. */
export const measureDecodedProgress = (
  angles: PackageMediaAngle[],
  syncData: VideoSyncData | undefined,
  time: number,
  elapsed: number,
  phase: 'starting' | 'holding',
): number | undefined => {
  if (!angles.length) return undefined;
  let progress = elapsed;
  for (const [index, angle] of angles.entries()) {
    const active = resolveMediaTime(
      { clips: angle.clips, offsetSeconds: getAngleOffset(syncData, index) },
      time,
    );
    const video = getVideoJsPlayer(`video_${index}`)
      ?.el?.()
      ?.querySelector('video');
    if (
      !active ||
      !('sourceKind' in active.clip) ||
      active.clip.sourceKind !== 'local' ||
      !(video instanceof HTMLVideoElement) ||
      video.ended ||
      video.error ||
      !video.currentSrc.startsWith('file:') ||
      video.currentSrc !== formatSource(active.clip.source) ||
      !Number.isFinite(video.currentTime) ||
      getRangePlaybackClock(video)
    )
      return undefined;
    if (
      video.seeking ||
      video.paused ||
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
    )
      progress = 0;
    const decoded = video.currentTime - active.sourceTime;
    // All angles must have started. Once they have, the primary owns startup
    // placement; a slower secondary must not rewind the primary. At a real
    // hold, only the progress shared by every decoder can be committed.
    progress = Math.min(progress, active.globalEnd - time);
    if (phase === 'holding' || index === 0 || decoded <= 0)
      progress = Math.min(progress, decoded);
  }
  return Math.max(0, progress);
};

/** An unobservable angle cannot contribute progress on entry to a hold. */
export const commonProgressBeforeHold = (
  angles: PackageMediaAngle[],
  syncData: VideoSyncData | undefined,
  time: number,
  elapsed: number,
): number => measureDecodedProgress(angles, syncData, time, elapsed, 'holding') ?? 0;

/** Paused seeks must request missing ranges without waiting for a playing rAF. */
export const demandPackagePlaybackRanges = (
  angles: PackageMediaAngle[],
  syncData: VideoSyncData | undefined,
  time: number,
  seek: boolean,
): void => {
  angles.forEach((angle, index) => {
    const active = resolveMediaTime(
      { clips: angle.clips, offsetSeconds: getAngleOffset(syncData, index) },
      time,
    );
    if (!active) return;
    const video = getVideoJsPlayer(`video_${index}`)
      ?.el?.()
      ?.querySelector('video');
    if (!(video instanceof HTMLVideoElement)) return;
    const ranges = getRangePlaybackClock(video);
    if (seek) ranges?.seek(active.sourceTime);
    else ranges?.demand(active.sourceTime);
  });
};
