import { confirmedDisplayedTime } from '../../../../shared/media/waitForVideoPresentation';
import { decodedVideoFrames } from '../../../../shared/media/decodedVideoFrames';
import { useCallback, useLayoutEffect, useRef } from 'react';
import { getVideoJsPlayer } from '../../shared/videojs/videoJsAdapter';
import { getNativePlayback } from '../../shared/nativePlayback/nativePlaybackRegistry';
import { getRangePlaybackClock } from '../../shared/playbackRanges/rangePlaybackRegistry';

/** A 6x forward timebase can lead the last image that the user actually saw. */
export function useFastForwardFrame(
  source: string | null,
  playing = true,
): (requestedTime?: number) => number | undefined {
  const read = useRef<(() => number | undefined) | undefined>(undefined);
  useLayoutEffect(() => {
    if (!source || !playing) return;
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
          interval?: number;
        }
      | undefined;
    let sawFastImage = false;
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
    const invalidate = (): void => {
      settledClock = false;
      frame = undefined;
      sawFastImage = false;
      if (id !== undefined) video.cancelVideoFrameCallback(id);
      id = undefined;
    };
    // Chromium can present a completed internal seek while the player is
    // still paused, before the following playing event.
    const canObserve = (): boolean =>
      ownsSource() && (!video.paused || settledClock);
    const watch = (): void => {
      if (
        id !== undefined ||
        !canObserve() ||
        (video.playbackRate !== 6 && video.playbackRate !== 1)
      )
        return;
      const request = video.requestVideoFrameCallback(
        (at, { mediaTime, presentedFrames }) => {
          if (id !== request) return;
          id = undefined;
          if (!canObserve()) return;
          // Keep tracking the displayed image when key release restores 1x.
          if (Number.isFinite(mediaTime)) {
            // These are source timestamps. The two most recent presented
            // images may both precede a 6x-to-1x handoff.
            const interval =
              frame &&
              presentedFrames === frame.presented + 1 &&
              mediaTime > frame.pts
                ? mediaTime - frame.pts
                : undefined;
            if (video.playbackRate === 6) sawFastImage = true;
            frame = {
              pts: mediaTime,
              at,
              presented: presentedFrames,
              interval,
              displayed: decodedVideoFrames(video),
            };
          }
          if (!video.paused) watch();
        },
      );
      id = request;
    };
    // A settled seek can already be on screen before Chromium dispatches
    // seeked or attaches our next presentation callback. Read the decoded
    // frame once at key-down, without copying pixels or starting a seek.
    const decodedOrigin = (): number | undefined => {
      if (
        typeof VideoFrame === 'undefined' ||
        !settledClock ||
        video.playbackRate !== 1 ||
        video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
      )
        return undefined;
      try {
        const snapshot = new VideoFrame(video);
        try {
          const pts = snapshot.timestamp / 1_000_000;
          return Number.isFinite(pts) && pts >= 0 && pts <= video.currentTime
            ? pts
            : undefined;
        } finally {
          snapshot.close();
        }
      } catch {
        return undefined;
      }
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
          ? (decodedOrigin() ?? video.currentTime)
          : undefined;
      }
      if (video.paused) return undefined;
      const age = performance.now() - frame.at;
      if (age <= 100) return frame.pts;
      const displayed = decodedVideoFrames(video);
      if (frame.displayed && displayed === frame.displayed) return frame.pts;

      // After fast-forward the newest presented PTS is a lower bound even
      // when Chromium skips callbacks during the handoff. Only carry it
      // across one counted image in the same uninterrupted forward stream.
      if (
        sawFastImage &&
        video.playbackRate === 1 &&
        Number.isFinite(frame.presented) &&
        frame.displayed &&
        displayed === frame.displayed + 1 &&
        video.currentTime >= frame.pts
      )
        return frame.pts;

      // Chromium can count the next image before the frame callback sees it.
      // At 1x, use the last presented PTS only within the observed interval
      // on both clocks, including while waiting for the first 1x image.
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
      return decodedOrigin();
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
  }, [source, playing]);
  return useCallback(
    (requestedTime?: number) => {
      if (!source) return requestedTime;
      const video = getVideoJsPlayer('video_0')?.el?.()?.querySelector('video');
      if (
        video instanceof HTMLVideoElement &&
        video.isConnected &&
        video.currentSrc === source &&
        !video.error &&
        !getNativePlayback() &&
        !getRangePlaybackClock(video)
      ) {
        const displayed = confirmedDisplayedTime(video, requestedTime);
        if (displayed !== undefined) return displayed;
      }
      return requestedTime ?? read.current?.();
    },
    [source],
  );
}
