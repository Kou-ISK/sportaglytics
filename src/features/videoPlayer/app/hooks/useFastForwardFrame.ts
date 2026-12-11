import { decodedVideoFrames } from '../../../../shared/media/decodedVideoFrames';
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
    let frame:
      | {
          pts: number;
          at: number;
          displayed?: number;
          presented: number;
          rate: number;
          interval?: number;
        }
      | undefined;
    let id: number | undefined;
    let settledClock = !video.paused && !video.seeking;
    const ownsSource = (): boolean =>
      video.isConnected &&
      !video.seeking &&
      !video.ended &&
      !video.error &&
      video.currentSrc === source &&
      !getNativePlayback() &&
      !getRangePlaybackClock(video);
    const current = (): boolean => ownsSource() && !video.paused;
    const invalidate = (): void => {
      settledClock = false;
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
      const request = video.requestVideoFrameCallback(
        (at, { mediaTime, presentedFrames }) => {
          if (id !== request) return;
          id = undefined;
          if (!current()) return;
          // Keep tracking the displayed image when key release restores 1x.
          if (Number.isFinite(mediaTime)) {
            const rate = video.playbackRate;
            const interval =
              frame?.rate === 1 &&
              rate === 1 &&
              presentedFrames === frame.presented + 1 &&
              mediaTime > frame.pts
                ? mediaTime - frame.pts
                : undefined;
            frame = {
              pts: mediaTime,
              at,
              presented: presentedFrames,
              rate,
              interval,
              displayed: decodedVideoFrames(video),
            };
          }
          watch();
        },
      );
      id = request;
    };
    read.current = () => {
      if (
        !ownsSource() ||
        getVideoJsPlayer('video_0')?.el?.()?.querySelector('video') !== video ||
        (video.playbackRate !== 6 && video.playbackRate !== 1)
      )
        return undefined;
      // A rate handoff may align the HTML player with an internal seek. The
      // package clock can still be ahead after the seek settles and before
      // the compositor delivers its first callback for this position.
      if (!frame) {
        return settledClock &&
          video.playbackRate === 1 &&
          video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
          Number.isFinite(video.currentTime)
          ? video.currentTime
          : undefined;
      }
      if (video.paused) return undefined;
      const age = performance.now() - frame.at;
      if (age <= 100) return frame.pts;
      const displayed = decodedVideoFrames(video);
      if (frame.displayed && displayed === frame.displayed) return frame.pts;

      // Chromium can count the next image before the frame callback sees it.
      // During uninterrupted 1x playback the last presented PTS is still a
      // bounded reverse origin while both clocks are inside one observed frame.
      if (
        frame.displayed &&
        displayed === frame.displayed + 1 &&
        video.playbackRate === 1 &&
        frame.interval !== undefined &&
        age <= frame.interval * 1000 &&
        video.currentTime >= frame.pts &&
        video.currentTime < frame.pts + frame.interval
      )
        return frame.pts;
      return undefined;
    };
    const invalidations = ['pause', 'seeking', 'loadstart', 'emptied'];
    const resume = (): void => {
      settledClock = true;
      watch();
    };
    const starts = ['play', 'ratechange'];
    const settled = ['seeked', 'playing'];
    for (const event of invalidations)
      video.addEventListener(event, invalidate);
    for (const event of starts) video.addEventListener(event, watch);
    for (const event of settled) video.addEventListener(event, resume);
    window.addEventListener('video-seek-start', invalidate);
    watch();
    return () => {
      read.current = undefined;
      invalidate();
      for (const event of invalidations)
        video.removeEventListener(event, invalidate);
      for (const event of starts) video.removeEventListener(event, watch);
      for (const event of settled) video.removeEventListener(event, resume);
      window.removeEventListener('video-seek-start', invalidate);
    };
  }, [source]);
  return useCallback(() => read.current?.(), []);
}
