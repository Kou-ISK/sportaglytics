import type { PackageMediaAngle } from '../../../../types/package/media';
import type { VideoSyncData } from '../../../../types/video/sync';
import {
  getAngleOffset,
  resolveMediaTime,
} from '../../../../shared/media/mediaTimeline';
import { formatSource } from '../../../../shared/media/videoSource';
import { issueVideoPresentationSeek } from '../../../../shared/media/waitForVideoPresentation';
import { getRangePlaybackClock } from '../../shared/playbackRanges/rangePlaybackRegistry';
import { getVideoJsPlayer } from '../../shared/videojs/videoJsAdapter';

const bufferedAt = (video: HTMLVideoElement, position: number): boolean => {
  for (let i = 0; i < video.buffered.length; i++) {
    if (video.buffered.start(i) <= position && video.buffered.end(i) > position)
      return true;
  }
  return false;
};

/** Keep a local angle's start frame current while its play request is pending. */
export function prepareLocalAngleStart(
  angles: PackageMediaAngle[],
  sync: VideoSyncData | undefined,
  time: number,
  stillStarting: () => boolean,
): () => void {
  const noop = () => {};
  if (
    angles.length < 2 ||
    !angles.every(
      (angle) =>
        angle.playbackFormat !== 'fragmented-mp4' &&
        angle.clips.length === 1 &&
        angle.clips[0].sourceKind === 'local' &&
        Number.isFinite(angle.clips[0].durationSeconds),
    )
  )
    return noop;
  const positions = angles.map((angle, index) => {
    const active = resolveMediaTime(
      { clips: angle.clips, offsetSeconds: getAngleOffset(sync, index) },
      time,
    );
    const video = getVideoJsPlayer(`video_${index}`)
      ?.el?.()
      ?.querySelector('video');
    if (
      !active ||
      !(video instanceof HTMLVideoElement) ||
      getRangePlaybackClock(video)
    )
      return null;
    const source = formatSource(active.clip.source);
    if (!source.startsWith('file:') || video.currentSrc !== source) return null;
    return { video, source, active };
  });
  const primary = positions[0];
  const pending = new Set(
    positions
      .slice(1)
      .filter((item) => item !== null)
      .filter((item) => item.video.paused),
  );
  if (!primary || !pending.size) return noop;
  const timer = window.setInterval(() => {
    if (
      !stillStarting() ||
      primary.video.currentSrc !== primary.source ||
      primary.video.ended ||
      primary.video.error
    ) {
      window.clearInterval(timer);
      return;
    }
    for (const item of pending) {
      const { video, active, source } = item;
      if (
        !video.paused ||
        video.ended ||
        video.error ||
        video.currentSrc !== source
      ) {
        pending.delete(item);
        continue;
      }
      if (
        primary.video.paused ||
        primary.video.seeking ||
        video.seeking ||
        primary.video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ||
        video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA
      )
        continue;
      const global =
        primary.video.currentTime - primary.active.sourceTimeOffset;
      const target = global + active.sourceTimeOffset;
      if (
        global >= primary.active.globalEnd ||
        target < 0 ||
        global >= active.globalEnd ||
        target - video.currentTime < 0.05 ||
        !bufferedAt(video, target)
      )
        continue;
      issueVideoPresentationSeek(video, () => {
        video.currentTime = target;
      });
    }
    if (!pending.size) window.clearInterval(timer);
  }, 32);
  return () => window.clearInterval(timer);
}
