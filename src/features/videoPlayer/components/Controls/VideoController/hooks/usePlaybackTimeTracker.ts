import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { VideoSyncData } from '../../../../../../types/video/sync';
import type { GetExistingVideoJsPlayer } from './useExistingVideoJsPlayer';
import { usePlaybackClockSync } from './usePlaybackClockSync';
import { usePlaybackTimeWarnings } from './usePlaybackTimeWarnings';

interface Params {
  videoList: string[];
  isVideoPlaying: boolean;
  maxSec: number;
  syncData?: VideoSyncData;
  getExistingPlayer: GetExistingVideoJsPlayer;
  lastManualSeekTimestamp: React.MutableRefObject<number>;
  safeSetCurrentTime: (time: number, source?: string) => void;
  timelineClockTime?: number;
}

export const usePlaybackTimeTracker = ({
  videoList,
  isVideoPlaying,
  maxSec,
  syncData,
  getExistingPlayer,
  lastManualSeekTimestamp,
  safeSetCurrentTime,
  timelineClockTime,
}: Params) => {
  const [localTime, setVideoTime] = useState(0);
  // Package playback already publishes every clock tick. Mirroring each one
  // into React state caused a second commit of the controls even when hidden.
  // Retain the last committed value only for the return to local playback.
  const lastPackageTime = useRef(timelineClockTime);
  const videoTime = timelineClockTime ?? lastPackageTime.current ?? localTime;
  useLayoutEffect(() => {
    if (
      timelineClockTime === undefined &&
      lastPackageTime.current !== undefined
    )
      setVideoTime(lastPackageTime.current);
    lastPackageTime.current = timelineClockTime;
  }, [timelineClockTime]);

  useEffect(() => {
    if (isNaN(videoTime)) {
      setVideoTime(0);
    }
  }, [videoTime]);

  usePlaybackTimeWarnings({ videoTime, maxSec });
  usePlaybackClockSync({
    videoList,
    isVideoPlaying,
    maxSec,
    syncData,
    getExistingPlayer,
    lastManualSeekTimestamp,
    safeSetCurrentTime,
    videoTime,
    setVideoTime,
    disabled: timelineClockTime !== undefined,
  });

  return { videoTime, setVideoTime };
};
