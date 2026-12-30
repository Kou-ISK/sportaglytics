import { htmlPlaybackAllowed } from '../../../../shared/nativePlayback/playbackAuthority';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  primaryRevision,
  subscribePrimary,
} from '../../../../shared/videojs/primaryBinding';
import type { VideoSyncData } from '../../../../../../types/video/sync';
import {
  calculateAdjustedCurrentTimes,
  calculateBlockStates,
} from '../utils/syncCalculations';
import {
  getVideoJsPlayer,
  getVideoJsPlayerCurrentTime,
} from '../../../../shared/videojs/videoJsAdapter';
import { useSyncDebugLogging } from './useSyncDebugLogging';

interface UseSyncPlaybackParams {
  videoList: string[];
  syncData?: VideoSyncData;
  isVideoPlaying: boolean;
  forceUpdateKey: number;
  debugLogging?: boolean;
  syncMode?: 'auto' | 'manual';
}

interface UseSyncPlaybackReturn {
  primaryClock: number;
  adjustedCurrentTimes: number[];
  blockPlayStates: boolean[];
  isSeekingRef: React.MutableRefObject<boolean>;
  setPrimaryClock: (time: number) => void;
  lastReportedTimeRef: React.MutableRefObject<number>;
}

export const useSyncPlayback = ({
  videoList,
  syncData,
  isVideoPlaying,
  forceUpdateKey,
  syncMode = 'auto',
  debugLogging = false,
}: UseSyncPlaybackParams): UseSyncPlaybackReturn => {
  const binding = useSyncExternalStore(subscribePrimary, primaryRevision);
  const [primaryClock, setPrimaryClock] = useState(0);
  const lastReportedTimeRef = useRef(0);
  const isSeekingRef = useRef(false);
  const offset = syncData?.syncOffset ?? 0;
  const offsets = useMemo(
    () =>
      videoList.map((_, index) =>
        index === 0 ? 0 : (syncData?.angleOffsets?.[index] ?? offset),
      ),
    [offset, syncData?.angleOffsets, videoList],
  );
  const analyzed = syncData?.isAnalyzed ?? false;
  const isManualMode = syncMode === 'manual';
  const activePlayerCount = useMemo(
    () => videoList.filter((src) => src && src.trim() !== '').length,
    [videoList],
  );

  useEffect(() => {
    if (forceUpdateKey <= 0) {
      return;
    }

    let attempts = 0;
    const maxAttempts = 10;
    const pollInterval = 30;

    const updatePrimaryClock = () => {
      if (!htmlPlaybackAllowed()) return true;
      try {
        const player = getVideoJsPlayer('video_0');
        const current = player ? getVideoJsPlayerCurrentTime(player) : null;
        if (current !== null) {
          setPrimaryClock(current);
          lastReportedTimeRef.current = current;
          return true;
        }
      } catch {
        /* noop */
      }
      return false;
    };

    const timer = setInterval(() => {
      attempts++;
      if (updatePrimaryClock() || attempts >= maxAttempts) {
        clearInterval(timer);
      }
    }, pollInterval);

    if (updatePrimaryClock()) {
      clearInterval(timer);
    }

    return () => clearInterval(timer);
  }, [forceUpdateKey, binding]);

  useEffect(() => {
    const handleSeekStart = () => {
      isSeekingRef.current = true;
    };
    const handleSeekEnd = () => {
      isSeekingRef.current = false;
    };

    window.addEventListener('video-seek-start', handleSeekStart);
    window.addEventListener('video-seek-end', handleSeekEnd);

    return () => {
      window.removeEventListener('video-seek-start', handleSeekStart);
      window.removeEventListener('video-seek-end', handleSeekEnd);
    };
  }, []);

  useEffect(() => {
    const player = getVideoJsPlayer('video_0');
    if (!player || !isVideoPlaying) {
      return;
    }

    if (lastReportedTimeRef.current === 0) {
      lastReportedTimeRef.current = primaryClock;
    }

    const reportThreshold = 0.08;
    const handleTimeUpdate = () => {
      if (!htmlPlaybackAllowed() || isSeekingRef.current) {
        return;
      }
      try {
        const current = getVideoJsPlayerCurrentTime(player);
        if (
          current !== null &&
          Math.abs(current - lastReportedTimeRef.current) >= reportThreshold
        ) {
          setPrimaryClock(current);
          lastReportedTimeRef.current = current;
        }
      } catch {
        /* noop */
      }
    };

    player.on?.('timeupdate', handleTimeUpdate);
    return () => {
      player.off?.('timeupdate', handleTimeUpdate);
    };
  }, [binding, isVideoPlaying, primaryClock, videoList.join('|')]);

  const adjustedCurrentTimes = useMemo(() => {
    return calculateAdjustedCurrentTimes(videoList, primaryClock, offsets);
  }, [videoList, primaryClock, offsets]);

  const blockPlayStates = useMemo(() => {
    if (isManualMode) {
      return videoList.map(() => false);
    }
    return calculateBlockStates({
      videoList,
      analyzed,
      offsets,
      primaryClock,
    });
  }, [videoList, analyzed, offsets, primaryClock, isManualMode]);

  useSyncDebugLogging({
    enabled: debugLogging,
    primaryClock,
    offset,
    analyzed,
    activePlayers: activePlayerCount,
  });

  return {
    primaryClock,
    adjustedCurrentTimes,
    blockPlayStates,
    isSeekingRef,
    setPrimaryClock,
    lastReportedTimeRef,
  };
};
