import { useCallback, useLayoutEffect, useRef } from 'react';
import { getVideoJsPlayer } from '../../shared/videojs/videoJsAdapter';
import { getNativePlayback } from '../../shared/nativePlayback/nativePlaybackRegistry';
import { getRangePlaybackClock } from '../../shared/playbackRanges/rangePlaybackRegistry';

/** A 6x forward timebase can lead the last image that the user actually saw. */
export function useFastForwardFrame(
  source: string | null,
): () => number | undefined {
  const read = useRef<(() => number | undefined) | undefined>(undefined);
  useLayoutEffect(() => {
    if (!source) return;
    const video = getVideoJsPlayer('video_0')?.el?.()?.querySelector('video');
    if (
      !(video instanceof HTMLVideoElement) ||
      !video.requestVideoFrameCallback
    )
      return;
    let frame: { pts: number; at: number } | undefined;
    let id: number | undefined;
    const current = (): boolean =>
      video.isConnected &&
      !video.paused &&
      !video.seeking &&
      !video.ended &&
      !video.error &&
      video.currentSrc === source &&
      !getNativePlayback() &&
      !getRangePlaybackClock(video);
    const invalidate = (): void => {
      frame = undefined;
      if (id !== undefined) video.cancelVideoFrameCallback(id);
      id = undefined;
    };
    const watch = (): void => {
      if (
        id !== undefined ||
        !current() ||
        (video.playbackRate !== 6 && video.playbackRate !== 1)
      )
        return;
      const request = video.requestVideoFrameCallback((at, { mediaTime }) => {
        if (id !== request) return;
        id = undefined;
        if (!current()) return;
        // Keep tracking the displayed image when key release restores 1x.
        if (Number.isFinite(mediaTime)) frame = { pts: mediaTime, at };
        watch();
      });
      id = request;
    };
    read.current = () => {
      // 100 ms is the largest elapsed tick admitted by the held transport.
      if (
        !frame ||
        performance.now() - frame.at > 100 ||
        !current() ||
        getVideoJsPlayer('video_0')?.el?.()?.querySelector('video') !== video ||
        (video.playbackRate !== 6 && video.playbackRate !== 1)
      )
        return undefined;
      return frame.pts;
    };
    const invalidations = ['pause', 'seeking', 'loadstart', 'emptied'];
    const starts = ['play', 'playing', 'seeked', 'ratechange'];
    for (const event of invalidations)
      video.addEventListener(event, invalidate);
    for (const event of starts) video.addEventListener(event, watch);
    window.addEventListener('video-seek-start', invalidate);
    watch();
    return () => {
      read.current = undefined;
      invalidate();
      for (const event of invalidations)
        video.removeEventListener(event, invalidate);
      for (const event of starts) video.removeEventListener(event, watch);
      window.removeEventListener('video-seek-start', invalidate);
    };
  }, [source]);
  return useCallback(() => read.current?.(), []);
}
