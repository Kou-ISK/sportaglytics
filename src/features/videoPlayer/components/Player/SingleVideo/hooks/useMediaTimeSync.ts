import {
  clearLocalDriftSeek,
  noteLocalDriftSeek,
} from '../../../../../../shared/media/localDriftSeek';
import { REVERSE_PAUSE_HANDOFF } from '../../../../../../shared/media/reversePauseHandoff';
import {
  isConfirmedDisplayedFrame,
  issueVideoPresentationSeek,
} from '../../../../../../shared/media/waitForVideoPresentation';
import {
  htmlPlaybackAllowed,
  playbackAuthorityRevision,
  subscribePlaybackAuthority,
} from '../../../../shared/nativePlayback/playbackAuthority';
import { getRangePlaybackClock } from '../../../../shared/playbackRanges/rangePlaybackRegistry';
import { RunningPackageTime } from '../../../../shared/runningPackageTime';
import { useContext, useSyncExternalStore } from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
interface ClockPlayer {
  el?: () => Element | undefined;
  currentTime: (time?: number) => number | undefined;
  seeking: () => boolean;
  currentSrc?: () => string;
  duration?: () => number | undefined;
  seekable?: () => TimeRanges | undefined;
  on: (event: string, listener: () => void) => unknown;
  off: (event: string, listener: () => void) => unknown;
}

const canFinishPendingLocalSeek = (player: ClockPlayer): boolean => {
  try {
    const duration = player.duration?.();
    const ranges = player.seekable?.();
    const pendingTime = player.currentTime();
    return Boolean(
      player.currentSrc?.().startsWith('file://') &&
      duration !== undefined &&
      Number.isFinite(duration) &&
      duration > 0 &&
      ranges?.length === 1 &&
      ranges.start(0) <= 0 &&
      ranges.end(0) >= duration &&
      pendingTime !== undefined &&
      Number.isFinite(pendingTime) &&
      pendingTime >= 0 &&
      pendingTime <= duration,
    );
  } catch {
    return false;
  }
};

// A small forward seek throws away decoded frames even when the file is fully
// buffered. A healthy secondary at normal speed can recover that lag in place.
const secondaryCatchupRate = 1.125;
const catchupWindowSeconds = 4;
const alignedLagSeconds = 0.035;
// Only correct in place when the secondary can reach alignment within the
// time budget. Larger discontinuities still need an immediate seek.
const recoverableLagSeconds =
  alignedLagSeconds + (secondaryCatchupRate - 1) * catchupWindowSeconds;
interface SecondaryCorrection {
  video: HTMLVideoElement;
  startedAt: number;
  sampledAt: number;
  primary: number;
  secondary: number;
  rate: number;
}

// On some Mac media sinks the requested rate exceeds the rate at which the
// silent media clock actually advances. Measure both clocks before adapting.
const updateSecondaryRate = (correction: SecondaryCorrection, now: number, target: number) => {
  const elapsed = (now - correction.sampledAt) / 1000;
  if (elapsed < 0.20) return;
  const position = correction.video.currentTime;
  const primaryAdvance = target - correction.primary;
  const secondaryAdvance = position - correction.secondary;
  correction.sampledAt = now;
  correction.primary = target;
  correction.secondary = position;
  if (primaryAdvance <= 0 || secondaryAdvance <= 0 || secondaryAdvance - primaryAdvance >= 0.08 * elapsed) return;
  // Use a short window of real decoder progress. Never change a stopped
  // decoder's speed or keep accelerating after alignment.
  const desiredAdvance = primaryAdvance + Math.min(target - position, 0.25 * elapsed);
  const rate = Math.min(2, Math.ceil(20 * correction.rate * desiredAdvance / secondaryAdvance) / 20);
  if (rate <= correction.rate) return;
  correction.video.playbackRate = rate;
  correction.rate = correction.video.playbackRate;
};

const canCatchUpInBuffer = (
  video: HTMLVideoElement,
  target: number,
  correction: SecondaryCorrection | null,
): boolean => {
  const lag = target - video.currentTime;
  if (
    !Number.isFinite(lag) ||
    !video.muted ||
    video.paused ||
    video.ended ||
    video.error ||
    video.seeking ||
    video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ||
    video.playbackRate !== (correction?.rate ?? 1) ||
    lag <= (correction ? alignedLagSeconds : 0.15) ||
    lag > recoverableLagSeconds
  ) return false;
  for (let i = 0; i < video.buffered.length; i++) {
    if (video.buffered.start(i) <= video.currentTime && video.buffered.end(i) >= target + 0.08)
      return true;
  }
  return false;
};

/** Coalesce seeks while decoding; native playback advances between corrections. */
export const useMediaTimeSync = (
  playerRef: MutableRefObject<ClockPlayer | null>,
  ready: boolean,
  targetTime: number | undefined,
  playing: boolean,
  rate = 1,
  playerId?: string,
): void => {
  const readRunningTime = useContext(RunningPackageTime);
  const authority = useSyncExternalStore(
    subscribePlaybackAuthority,
    playbackAuthorityRevision,
    playbackAuthorityRevision,
  );
  const latest = useRef({ targetTime, playing, rate, ready });
  const lastRequestedTime = useRef<number | undefined>(undefined);
  const force = useRef(true);
  const exactReverse = useRef(false);
  const pendingReverseTarget = useRef<{
    previous: number | undefined;
    source: string | undefined;
  } | null>(null);
  const waitForPendingSeek = useRef(false);
  const deferredPause = useRef<{ source: string; signal: AbortSignal } | null>(null);
  useLayoutEffect(() => {
    if (latest.current.playing !== playing) pendingReverseTarget.current = null;
    // Returning from a recording gap must replace any unfinished old seek.
    if (latest.current.targetTime === undefined && targetTime !== undefined) {
      force.current = true;
      waitForPendingSeek.current = false;
    }
    if (
      latest.current.targetTime !== targetTime ||
      latest.current.playing !== playing
    )
      lastRequestedTime.current = undefined;
    latest.current = { targetTime, playing, rate, ready };
  }, [targetTime, playing, rate, ready]);
  const catchup = useRef<SecondaryCorrection | null>(null);
  const releaseCatchup = useCallback(() => {
    const correction = catchup.current;
    catchup.current = null;
    if (correction && correction.video.playbackRate === correction.rate)
      correction.video.playbackRate = latest.current.rate;
  }, []);
  const lastSeekAt = useRef(-Infinity);
  const sync = useCallback((): void => {
    const player = playerRef.current;
    const state = latest.current;
    if (
      !htmlPlaybackAllowed() ||
      !state.ready ||
      !player ||
      state.targetTime === undefined ||
      !Number.isFinite(state.targetTime) ||
      (player.seeking() && (!force.current || waitForPendingSeek.current))
    ) {
      releaseCatchup();
      return;
    }
    if (pendingReverseTarget.current) {
      if (pendingReverseTarget.current.previous === state.targetTime) return;
      pendingReverseTarget.current = null;
    }
    const now = performance.now();
    const forced = force.current;
    if (
      !forced &&
      !state.playing &&
      deferredPause.current &&
      deferredPause.current.source === player.currentSrc?.()
    ) return;
    const precise = forced || !state.playing;
    if (precise || state.rate !== 1) releaseCatchup();
    const tolerance =
      forced && exactReverse.current
        ? 0.000001
        : precise
          ? 0.015
          : 0.15 * Math.max(1, state.rate);
    if (!precise && now - lastSeekAt.current < 250) return;
    force.current = false;
    exactReverse.current = false;
    waitForPendingSeek.current = false;
    const video = player.el?.()?.querySelector('video');
    if (
      !forced &&
      !state.playing &&
      video instanceof HTMLVideoElement &&
      isConfirmedDisplayedFrame(video, state.targetTime)
    )
      return;
    const position = player.currentTime() ?? 0;
    let targetTime = state.targetTime;
    if (
      !precise &&
      playerId &&
      readRunningTime &&
      (catchup.current || Math.abs(position - targetTime) > tolerance)
    ) {
      const source = player.currentSrc?.() ?? '';
      const sample = readRunningTime(playerId, source);
      if (sample) {
        const correction = catchup.current?.video === video ? catchup.current : null;
        if (
          playerId !== 'video_0' &&
          state.rate === 1 &&
          video instanceof HTMLVideoElement &&
          source.startsWith('file:') &&
          video.currentSrc === source &&
          !getRangePlaybackClock(video) &&
          (!correction || now - correction.startedAt < catchupWindowSeconds * 1000) &&
          canCatchUpInBuffer(video, sample.projected, correction)
        ) {
          if (correction) {
            updateSecondaryRate(correction, now, sample.projected);
          } else {
            releaseCatchup();
            clearLocalDriftSeek(video);
            video.playbackRate = secondaryCatchupRate;
            catchup.current = {
              video, startedAt: now, sampledAt: now, primary: sample.projected,
              secondary: video.currentTime, rate: video.playbackRate,
            };
          }
          return;
        }
        releaseCatchup();
        if (Math.abs(position - sample.projected) <= tolerance) return;
        // Only a position already reached by the package clock can drive a seek.
        targetTime = sample.committed;
      }
    }
    releaseCatchup();
    if (Math.abs(position - targetTime) <= tolerance) {
      // A completed seek may later be reset by the source's load restoration.
      // Only an unresolved request is suppressed; an aligned frame can drift again.
      lastRequestedTime.current = undefined;
      return;
    }
    // A decoder may clamp a target before its first frame. Repeating that
    // unchanged paused request from seeked/canplay would restart decoding forever.
    if (
      !state.playing &&
      !forced &&
      lastRequestedTime.current === state.targetTime
    )
      return;
    lastSeekAt.current = now;
    lastRequestedTime.current = targetTime;
    const target = Math.max(0, targetTime);
    const htmlVideo = video instanceof HTMLVideoElement ? video : null;
    if (htmlVideo) {
      if (!precise) noteLocalDriftSeek(htmlVideo, target);
      else clearLocalDriftSeek(htmlVideo);
    }
    issueVideoPresentationSeek(htmlVideo, () => {
      player.currentTime(target);
    });
  }, [playerRef, playerId, readRunningTime, releaseCatchup]);

  useEffect(() => {
    const player = playerRef.current;
    if (!ready || !player || !htmlPlaybackAllowed()) return;
    force.current = true;
    waitForPendingSeek.current = false;
    lastSeekAt.current = -Infinity;
    lastRequestedTime.current = undefined;
    let unsubscribePause = (): void => {};
    const forgetPause = (): void => {
      unsubscribePause();
      deferredPause.current = null;
    };
    const armPause = (event: Event): void => {
      forgetPause();
      const signal: unknown = event instanceof CustomEvent ? event.detail : undefined;
      const source = player.currentSrc?.();
      const clock = latest.current.targetTime;
      const duration = player.duration?.();
      // A 6× scheduler tick can travel at most 0.6 s. At a clip edge the
      // first requested position may clamp to the same local time or change
      // source; retain the normal pause/seek path in that case.
      if (
        !(signal instanceof AbortSignal) || signal.aborted ||
        !latest.current.playing || !source?.startsWith('file://') ||
        player.seeking() || clock === undefined || !duration ||
        !Number.isFinite(duration) || clock <= 0.6 || clock >= duration - 0.6
      ) return;
      deferredPause.current = { source, signal };
      const release = (): void => {
        // Let an explicit seek dispatched on the same stack invalidate this
        // handoff first. A tap released before its first target still aligns.
        queueMicrotask(() => {
          if (deferredPause.current?.signal !== signal) return;
          forgetPause();
          sync();
        });
      };
      signal.addEventListener('abort', release, { once: true });
      unsubscribePause = () => signal.removeEventListener('abort', release);
    };
    const clearDrift = (): void => {
      releaseCatchup();
      const video = player.el?.()?.querySelector('video');
      if (video instanceof HTMLVideoElement) clearLocalDriftSeek(video);
    };
    const requestSeek = (event: Event): void => {
      clearDrift();
      forgetPause();
      force.current = true;
      const detail: unknown =
        event instanceof CustomEvent ? event.detail : null;
      exactReverse.current =
        typeof detail === 'object' &&
        detail !== null &&
        'reverse' in detail &&
        detail.reverse === true;
      pendingReverseTarget.current = exactReverse.current
        ? { previous: latest.current.targetTime, source: player.currentSrc?.() }
        : null;
      // Finish one real image before decoding the latest drag position. Unknown
      // or evicted sources retain forced replacement because seeked may never arrive.
      waitForPendingSeek.current =
        player.seeking() && canFinishPendingLocalSeek(player);
    };
    const loading = (): void => {
      clearDrift();
      forgetPause();
      pendingReverseTarget.current = null;
      exactReverse.current = false;
    };
    const settled = (): void => {
      lastSeekAt.current = performance.now();
      sync();
    };
    const loaded = (): void => {
      const pending = pendingReverseTarget.current;
      if (
        pending &&
        pending.source !== undefined &&
        player.currentSrc?.() !== pending.source
      )
        pendingReverseTarget.current = null;
      // Some decoders reset the initial metadata seek when the first frame arrives.
      force.current = true;
      waitForPendingSeek.current = false;
      sync();
    };
    const checkMute = (): void => {
      if (catchup.current && !catchup.current.video.muted) releaseCatchup();
    };
    player.on('volumechange', checkMute);
    player.on('pause', releaseCatchup);
    player.on('loadstart', loading);
    player.on('seeked', settled);
    player.on('loadeddata', loaded);
    player.on('canplay', sync);
    window.addEventListener(REVERSE_PAUSE_HANDOFF, armPause);
    window.addEventListener('video-seek-start', requestSeek);
    sync();
    return () => {
      clearDrift();
      player.off('volumechange', checkMute);
      player.off('pause', releaseCatchup);
      player.off('loadstart', loading);
      player.off('seeked', settled);
      player.off('loadeddata', loaded);
      player.off('canplay', sync);
      forgetPause();
      window.removeEventListener(REVERSE_PAUSE_HANDOFF, armPause);
      window.removeEventListener('video-seek-start', requestSeek);
      pendingReverseTarget.current = null;
    };
  }, [playerRef, ready, sync, authority, releaseCatchup]);

  useEffect(sync, [sync, ready, targetTime, playing, rate, authority]);
};
