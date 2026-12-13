import { resolveMediaTime } from '../../../../shared/media/mediaTimeline';
import type { PackageMediaAngle } from '../../../../types/package/media';
import { getVideoJsPlayer } from '../../shared/videojs/videoJsAdapter';

// A live MSE element exposes package seconds, including across adjacent files.
// Only follow small, forward progress. A frozen decoder or a gap must leave
// the package clock free to advance and drive normal drift recovery.
export function liveDecoderTime(
  primary: PackageMediaAngle | undefined,
  time: number,
  elapsed: number,
  previous: number | undefined,
) {
  if (primary?.playbackFormat !== 'fragmented-mp4') return;
  const video = getVideoJsPlayer('video_0')?.el?.()?.querySelector('video');
  if (
    !(video instanceof HTMLVideoElement) ||
    !video.currentSrc.startsWith('blob:') ||
    video.paused ||
    video.ended ||
    video.error ||
    video.seeking ||
    video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA
  )
    return;
  const position = video.currentTime;
  if (
    !Number.isFinite(position) ||
    Math.abs(position - (time + elapsed)) > 0.15
  )
    return;
  const placement = { clips: primary.clips, offsetSeconds: 0 };
  const active = resolveMediaTime(placement, time);
  const sample = resolveMediaTime(placement, position);
  if (!active || !sample) return;
  if (
    active.clip !== sample.clip &&
    active.globalEnd !== sample.clip.timelineStartSeconds
  )
    return;
  return {
    position,
    progress:
      previous !== undefined && position > previous
        ? Math.min(elapsed, Math.max(0, position - time))
        : elapsed,
  };
}
