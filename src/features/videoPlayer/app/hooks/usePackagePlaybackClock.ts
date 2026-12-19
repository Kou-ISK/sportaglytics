import { liveDecoderTime } from './liveDecoderTime';
import { formatSource } from '../../../../shared/media/videoSource';
import { prepareLocalAngleStart } from './prepareLocalAngleStart';
import { useNativePackageClock } from './useNativePackageClock';
import { getNativePlayback } from '../../shared/nativePlayback/nativePlaybackRegistry';
import type { ReadRunningPackageTime } from '../../shared/runningPackageTime';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { PackageMediaAngle } from '../../../../types/package/media';
import type { VideoSyncData } from '../../../../types/video/sync';
import {
  getAngleOffset,
  getMediaTimelineEnd,
  resolveMediaTime,
} from '../../../../shared/media/mediaTimeline';
import {
  isPackageMediaBuffering,
  measureDecodedProgress,
  localAnglesReadyAtHold,
  hasLocalPrimaryClock,
  runningLocalPrimaryTime,
  commonProgressBeforeHold,
  demandPackagePlaybackRanges,
} from './packagePlaybackReadiness';

interface PackagePlaybackClockParams {
  mediaAngles: PackageMediaAngle[];
  syncData?: VideoSyncData;
  syncMode: 'auto' | 'manual';
  isVideoPlaying: boolean;
  videoPlayBackRate: number;
  currentTime: number;
  playbackTime?: number;
  setCurrentTime: Dispatch<SetStateAction<number>>;
  setIsVideoPlaying: Dispatch<SetStateAction<boolean>>;
  setMaxSec: Dispatch<SetStateAction<number>>;
  livePlaybackEnd?: number;
}

/** The package clock survives file boundaries and waits for captured media without entering a gap. */
export const usePackagePlaybackClock = ({
  mediaAngles,
  syncData,
  syncMode,
  isVideoPlaying,
  videoPlayBackRate,
  currentTime,
  playbackTime = currentTime,
  setCurrentTime,
  setIsVideoPlaying,
  setMaxSec,
  livePlaybackEnd,
}: PackagePlaybackClockParams): {
  useTimelineClock: boolean;
  timelineEnd: number;
  holdPlayback: boolean;
  readRunningTime: ReadRunningPackageTime;
  confirmPlaybackHold: () => boolean;
} => {
  const soleClip =
    mediaAngles.length === 1 && mediaAngles[0].clips.length === 1
      ? mediaAngles[0].clips[0]
      : null;
  const nativeOwned = useNativePackageClock(
    syncMode === 'auto' &&
      livePlaybackEnd === undefined &&
      soleClip?.sourceKind === 'local' &&
      soleClip.timelineStartSeconds === 0 &&
      getAngleOffset(syncData, 0) === 0
      ? formatSource(soleClip.source)
      : null,
    isVideoPlaying,
    videoPlayBackRate,
    setCurrentTime,
    setIsVideoPlaying,
  );
  // A playing local decoder remains the same clock when only its rate changes.
  // Restarting the RAF effect drops its last sample just as the player sync
  // checks the new 1x tolerance, causing a seek back to an older React tick.
  const singleLocalMaster =
    livePlaybackEnd === undefined &&
    mediaAngles.length === 1 &&
    hasLocalPrimaryClock(mediaAngles);
  const rateThatRestartsClock = singleLocalMaster
    ? undefined
    : videoPlayBackRate;
  const latestRate = useRef(videoPlayBackRate);
  useLayoutEffect(() => {
    latestRate.current = videoPlayBackRate;
  }, [videoPlayBackRate]);
  const [mediaBuffering, setMediaBuffering] = useState(false);
  const bufferingRef = useRef(false);
  const useTimelineClock =
    nativeOwned ||
    (syncMode === 'auto' &&
      mediaAngles.some((angle) => angle.clips.length > 0));
  const timelineEnd = useMemo(
    () =>
      Math.max(
        0,
        ...mediaAngles.map((angle, index) =>
          getMediaTimelineEnd({
            clips: angle.clips,
            offsetSeconds: getAngleOffset(syncData, index),
          }),
        ),
      ),
    [mediaAngles, syncData],
  );
  const durationsKnown = useMemo(
    () =>
      mediaAngles.every((angle) =>
        angle.clips.every((clip) => typeof clip.durationSeconds === 'number'),
      ),
    [mediaAngles],
  );
  const bounds = useRef({ livePlaybackEnd, timelineEnd, durationsKnown });
  bounds.current = { livePlaybackEnd, timelineEnd, durationsKnown };
  const media = useRef({ mediaAngles, syncData });
  media.current = { mediaAngles, syncData };
  const clock = useRef(currentTime);
  const seekRevision = useRef(0);
  const lastRunningFrame = useRef<{ at: number; rate: number; decoded: boolean } | null>(null);
  const confirmPlaybackHold = useCallback(() => {
    if (
      getNativePlayback() ||
      bounds.current.livePlaybackEnd !== undefined ||
      !localAnglesReadyAtHold(
        media.current.mediaAngles,
        media.current.syncData,
        clock.current,
      )
    )
      return true;
    // A new real stall must notify the transports even if it occurs before
    // the next animation frame observes this recovery.
    bufferingRef.current = false;
    setMediaBuffering(false);
    return false;
  }, []);
  const readRunningTime = useCallback<ReadRunningPackageTime>((id, source) => {
    const frame = lastRunningFrame.current;
    const { mediaAngles: angles, syncData: sync } = media.current;
    if (!frame) return undefined;
    const liveEnd = bounds.current.livePlaybackEnd;
    if (
      liveEnd === undefined &&
      (!hasLocalPrimaryClock(angles) || !source.startsWith('file:'))
    )
      return undefined;
    const index = angles.findIndex((_, i) => id === `video_${i}`);
    const angle = angles[index];
    if (!angle) return undefined;
    const placement = {
      clips: angle.clips,
      offsetSeconds: getAngleOffset(sync, index),
    };
    const elapsed =
      (Math.max(0, performance.now() - frame.at) * frame.rate) / 1000;
    const active = resolveMediaTime(placement, clock.current);
    if (liveEnd !== undefined) {
      // One MSE clock spans adjacent recorded fragments. A delayed render
      // must not rewind a decoder already between package clock samples.
      if (
        !active ||
        angle.playbackFormat !== 'fragmented-mp4' ||
        !source.startsWith('blob:')
      )
        return undefined;
      const projected = Math.max(
        clock.current,
        Math.min(liveEnd - 0.1, clock.current + elapsed),
      );
      const end = resolveMediaTime(placement, projected);
      if (
        !end ||
        (end.clip !== active.clip &&
          angle.clips.some(
            (clip) =>
              clip.timelineStartSeconds > active.clip.timelineStartSeconds &&
              clip.timelineStartSeconds <= end.clip.timelineStartSeconds &&
              (clip.gapBeforeSeconds ?? 0) > 0,
          ))
      )
        return undefined;
      return {
        committed: clock.current + placement.offsetSeconds,
        projected: projected + placement.offsetSeconds,
      };
    }
    if (
      !active ||
      formatSource(active.clip.source) !== source ||
      isPackageMediaBuffering(angles, sync, clock.current)
    )
      return undefined;
    // The decoder continues between rAF and a delayed React effect. Use the
    // same running interval as advance(), bounded by this file's placement.
    const primaryTime = frame.decoded
      ? runningLocalPrimaryTime(angles, sync, clock.current)
      : undefined;
    const projected = primaryTime ?? clock.current + elapsed;
    return projected < active.globalEnd
      ? {
          committed: active.sourceTime,
          projected: projected + active.sourceTimeOffset,
          ...(index > 0 && frame.rate === 1 && primaryTime !== undefined
            ? { decodedLocalSecondary: true as const }
            : {}),
        }
      : undefined;
  }, []);

  useLayoutEffect(() => {
    // Playing timeline demands come from the authoritative rAF/seek clock.
    // A delayed React commit must not bring range eviction/read back in time.
    if (getNativePlayback() || (isVideoPlaying && useTimelineClock)) return;
    demandPackagePlaybackRanges(
      mediaAngles,
      syncData,
      playbackTime,
      !isVideoPlaying,
    );
  }, [mediaAngles, syncData, playbackTime, isVideoPlaying, useTimelineClock]);
  // A delayed React commit may still contain an older tick. Never feed it back
  // into the running clock: that slows playback and forces repeated video seeks.
  const wasPlaying = useRef(isVideoPlaying);
  useLayoutEffect(() => {
    // Native observations (including the final stopped time) are authoritative
    // while native owns playback. Seed the next HTML rAF before releasing it.
    if (
      nativeOwned ||
      !isVideoPlaying ||
      !useTimelineClock ||
      !wasPlaying.current
    )
      clock.current = currentTime;
    wasPlaying.current = isVideoPlaying;
  }, [currentTime, isVideoPlaying, useTimelineClock, nativeOwned]);
  useEffect(() => {
    const seek = (event: Event): void => {
      const detail: unknown =
        event instanceof CustomEvent ? event.detail : null;
      if (typeof detail !== 'object' || detail === null || !('time' in detail))
        return;
      if (typeof detail.time === 'number' && Number.isFinite(detail.time)) {
        const requested = Math.max(-86400, Math.min(86400, detail.time));
        const native = getNativePlayback();
        if (native) {
          native.seek(
            requested,
            'seekMode' in detail &&
              (detail.seekMode === 'preview' || detail.seekMode === 'scrub')
              ? detail.seekMode
              : 'exact',
          );
          return;
        }
        seekRevision.current += 1;
        lastRunningFrame.current = null;
        clock.current = requested;
        demandPackagePlaybackRanges(
          media.current.mediaAngles,
          media.current.syncData,
          clock.current,
          true,
        );
      }
    };
    window.addEventListener('video-seek-start', seek);
    return () => window.removeEventListener('video-seek-start', seek);
  }, []);
  useEffect(() => {
    if (useTimelineClock && timelineEnd > 0) setMaxSec(timelineEnd);
  }, [useTimelineClock, timelineEnd, setMaxSec]);
  useEffect(() => {
    if (nativeOwned || !useTimelineClock || !isVideoPlaying) return;
    let frame = 0;
    let previous: number | undefined;
    let firstFrameAt: number | undefined = performance.now();
    const startedAtRevision = seekRevision.current;
    let positionedRevision = startedAtRevision;
    let lastLivePosition: number | undefined;
    const stopPreparing = bounds.current.livePlaybackEnd === undefined
      ? prepareLocalAngleStart(media.current.mediaAngles, media.current.syncData, clock.current,
          () => firstFrameAt !== undefined && startedAtRevision === seekRevision.current && !getNativePlayback())
      : undefined;
    const advance = (timestamp: number): void => {
      if (getNativePlayback()) return;
      const rate = rateThatRestartsClock ?? latestRate.current;
      const buffering = isPackageMediaBuffering(
        media.current.mediaAngles,
        media.current.syncData,
        clock.current,
      );
      const enteringHold = buffering && !bufferingRef.current;
      if (bufferingRef.current !== buffering) {
        bufferingRef.current = buffering;
        setMediaBuffering(buffering);
      }
      const elapsed =
        previous === undefined
          ? 0
          : (Math.max(0, timestamp - previous) / 1000) * rate;
      // play() may start both decoders before a busy renderer receives its
      // first animation frame. Wait for all angles, then use the real primary.
      const startupProgress =
        firstFrameAt !== undefined &&
        startedAtRevision === seekRevision.current &&
        bounds.current.livePlaybackEnd === undefined &&
        media.current.mediaAngles.length > 1 &&
        media.current.mediaAngles.every(
          (angle) =>
            angle.clips.length === 1 &&
            angle.playbackFormat !== 'fragmented-mp4',
        )
          ? measureDecodedProgress(
              media.current.mediaAngles,
              media.current.syncData,
              clock.current,
              (Math.max(0, timestamp - firstFrameAt) / 1000) *
                rate,
              'starting',
            )
          : undefined;
      // Ready data can precede a resolved play(). Keep the real transports
      // free to start, without moving the common clock ahead of both decoders.
      const waitingForStart = startupProgress === 0;
      if (!waitingForStart) firstFrameAt = undefined;
      // Elapsed wall time is not decoded media. Once started, keep the package
      // aligned with its running local master without seeking that master.
      const primaryPosition = previous !== undefined && !buffering && !waitingForStart &&
        bounds.current.livePlaybackEnd === undefined
        ? runningLocalPrimaryTime(media.current.mediaAngles, media.current.syncData, clock.current)
        : undefined;
      // Following an explicit seek, the old decoder must not reclaim the clock
      // before arriving at the newly positioned frame.
      if (primaryPosition !== undefined && Math.abs(primaryPosition - clock.current) <= 0.015)
        positionedRevision = seekRevision.current;
      const decoded = positionedRevision === seekRevision.current ? primaryPosition : undefined;
      const liveSample =
        bounds.current.livePlaybackEnd !== undefined && rate === 1 && !buffering
          ? liveDecoderTime(media.current.mediaAngles[0], clock.current, elapsed, lastLivePosition)
          : undefined;
      if (liveSample && Math.abs(liveSample.position - clock.current) <= 0.015)
        positionedRevision = seekRevision.current;
      lastLivePosition = liveSample?.position;
      const liveProgress = positionedRevision === seekRevision.current
        ? liveSample?.progress
        : undefined;
      const progress =
        enteringHold &&
        previous !== undefined &&
        bounds.current.livePlaybackEnd === undefined
          ? commonProgressBeforeHold(
              media.current.mediaAngles,
              media.current.syncData,
              clock.current,
              elapsed,
            )
          : buffering || waitingForStart
            ? 0
            : decoded !== undefined ? Math.max(0, decoded - clock.current) : Math.max(liveProgress ?? elapsed, startupProgress ?? 0);
      if ((previous !== undefined && !buffering) || progress > 0) {
        const { livePlaybackEnd, timelineEnd, durationsKnown } = bounds.current;
        const next = Math.min(86400, clock.current + progress);
        if (livePlaybackEnd !== undefined) {
          // Keep the last frame instead of seeking into an unfinished file. A later
          // segment update increases the limit; deliberate pause still stops this effect.
          clock.current = Math.max(
            clock.current,
            Math.min(next, Math.max(0, livePlaybackEnd - 0.1)),
          );
        } else if (durationsKnown && timelineEnd > 0 && next >= timelineEnd) {
          clock.current = timelineEnd;
          setIsVideoPlaying(false);
        } else clock.current = next;
        setCurrentTime(clock.current);
      }
      // Discard the waiting interval. Catching up to wall time would immediately
      // seek past the decoded frame and start another expensive decode.
      lastRunningFrame.current =
        !buffering &&
        !waitingForStart &&
        (previous !== undefined || (startupProgress ?? 0) > 0)
          ? { at: timestamp, rate, decoded: decoded !== undefined }
          : null;
      previous = buffering || waitingForStart ? undefined : timestamp;
      frame = requestAnimationFrame(advance);
    };
    frame = requestAnimationFrame(advance);
    return () => {
      lastRunningFrame.current = null;
      stopPreparing?.();
      cancelAnimationFrame(frame);
    };
  }, [
    isVideoPlaying,
    setCurrentTime,
    setIsVideoPlaying,
    useTimelineClock,
    rateThatRestartsClock,
    nativeOwned,
  ]);
  return {
    useTimelineClock,
    readRunningTime,
    confirmPlaybackHold,
    timelineEnd,
    holdPlayback:
      nativeOwned || (useTimelineClock && isVideoPlaying && mediaBuffering),
  };
};
