import { isRecentLocalDriftSeek } from '../../../../shared/media/localDriftSeek';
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

/** Current primary decoder position expressed in package time. */
export function decodedPrimaryTime(angle: PackageMediaAngle, offsetSeconds: number, time: number) {
  const active = resolveMediaTime({ clips: angle.clips, offsetSeconds }, time);
  const video = getVideoJsPlayer('video_0')?.el?.()?.querySelector('video');
  if (!active || !(video instanceof HTMLVideoElement) || video.paused || video.seeking ||
      video.ended || video.error || video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ||
      !video.currentSrc.startsWith('file:') || video.currentSrc !== formatSource(active.clip.source) ||
      getRangePlaybackClock(video) || !Number.isFinite(video.currentTime)) return undefined;
  return video.currentTime - active.sourceTimeOffset;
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
