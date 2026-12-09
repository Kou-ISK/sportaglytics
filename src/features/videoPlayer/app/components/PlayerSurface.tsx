import type { VideoViewMode } from '../../../../shared/media/angleView';
import React from 'react';
import { ConfirmPackageHold, RunningPackageTime } from '../../shared/runningPackageTime';
import { Box } from '@mui/material';
import { VideoPlayer, VideoController } from '../..';
import type { VideoSyncData } from '../../../../types/video/sync';
import type { PackageMediaAngle } from '../../../../types/package/metadata';
import { usePackagePlaybackClock } from '../hooks/usePackagePlaybackClock';
import { useNativePlaybackRestoration } from '../hooks/useNativePackageClock';
import { PlaybackCacheBoundary } from '../../components/PlaybackCache/PlaybackCacheBoundary';

interface PlayerSurfaceProps {
  videoList: string[];
  livePlaybackEnd?: number;
  isVideoPlaying: boolean;
  videoPlayBackRate: number;
  currentTime: number;
  playbackTime?: number;
  scrubbing?: boolean;
  maskedScrubAngles?: readonly number[];
  setCurrentTime: React.Dispatch<React.SetStateAction<number>>;
  setIsVideoPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setVideoPlayBackRate: React.Dispatch<React.SetStateAction<number>>;
  setMaxSec: React.Dispatch<React.SetStateAction<number>>;
  handleCurrentTime: (
    event: React.SyntheticEvent | Event,
    newValue: number | number[],
  ) => void;
  maxSec: number;
  syncData?: VideoSyncData;
  syncMode: 'auto' | 'manual';
  playerForceUpdateKey: number;
  viewMode: VideoViewMode;
  mediaAngles: PackageMediaAngle[];
  setMediaAngles: React.Dispatch<React.SetStateAction<PackageMediaAngle[]>>;
}

export const PlayerSurface: React.FC<PlayerSurfaceProps> = ({
  videoList,
  livePlaybackEnd,
  isVideoPlaying,
  videoPlayBackRate,
  currentTime,
  playbackTime = currentTime,
  scrubbing = false,
  maskedScrubAngles,
  setCurrentTime,
  setIsVideoPlaying,
  setVideoPlayBackRate,
  setMaxSec,
  handleCurrentTime,
  maxSec,
  syncData,
  syncMode,
  playerForceUpdateKey,
  viewMode,
  mediaAngles,
  setMediaAngles,
}) => {
  const restoreNativePlayback = useNativePlaybackRestoration(
    setCurrentTime,
    setVideoPlayBackRate,
    setIsVideoPlaying,
  );
  const { useTimelineClock, holdPlayback, readRunningTime, confirmPlaybackHold } =
    usePackagePlaybackClock({
      mediaAngles,
      syncData,
      syncMode,
      isVideoPlaying,
      videoPlayBackRate,
      currentTime,
      playbackTime,
      setCurrentTime,
      setIsVideoPlaying,
      setMaxSec,
      livePlaybackEnd,
    });

  return (
    <PlaybackCacheBoundary
      eligible={
        syncMode === 'auto' &&
        videoList.length === 1 &&
        livePlaybackEnd === undefined
      }
      playing={isVideoPlaying}
      scrubbing={scrubbing}
      timelineTime={currentTime}
      pause={() => setIsVideoPlaying(false)}
      onNativeRestored={restoreNativePlayback}
    >
      <Box
        data-video-fullscreen-root
        sx={{
          gridColumn: '1',
          gridRow: '1',
          position: 'relative',
          height: '100%',
          minHeight: 0,
          minWidth: 0,
          overflow: 'hidden',
          '&:hover .video-controls-overlay': {
            opacity: 1,
          },
        }}
      >
        <Box
          sx={{
            position: 'relative',
            width: '100%',
            height: '100%',
            minHeight: 0,
            minWidth: 0,
            overflow: 'hidden',
          }}
        >
          <ConfirmPackageHold.Provider value={confirmPlaybackHold}>
            <RunningPackageTime.Provider value={readRunningTime}>
              <VideoPlayer
                holdPlayback={holdPlayback}
                maskedScrubAngles={maskedScrubAngles}
                captureActive={livePlaybackEnd !== undefined}
                key={videoList.join('|')}
                videoList={videoList}
                isVideoPlaying={isVideoPlaying}
                videoPlayBackRate={videoPlayBackRate}
                setMaxSec={setMaxSec}
                syncData={syncData}
                syncMode={syncMode}
                currentTime={playbackTime}
                mediaAngles={mediaAngles}
                setMediaAngles={setMediaAngles}
                forceUpdateKey={playerForceUpdateKey}
                viewMode={viewMode}
              />
            </RunningPackageTime.Provider>
          </ConfirmPackageHold.Provider>
        </Box>

        {/* 自動モードでは共通コントローラーを表示 */}
        {syncMode === 'auto' && (
          <Box
            className="video-controls-overlay"
            sx={{
              position: 'absolute',
              bottom: 16,
              left: 16,
              right: 16,
              opacity: 0,
              transition: 'opacity 0.3s',
              zIndex: 1000,
            }}
          >
            <VideoController
              setIsVideoPlaying={setIsVideoPlaying}
              isVideoPlaying={isVideoPlaying}
              setVideoPlayBackRate={setVideoPlayBackRate}
              videoPlayBackRate={videoPlayBackRate}
              setCurrentTime={setCurrentTime}
              currentTime={currentTime}
              handleCurrentTime={handleCurrentTime}
              maxSec={maxSec}
              videoList={videoList}
              syncData={syncData}
              useTimelineClock={useTimelineClock}
            />
          </Box>
        )}
      </Box>
    </PlaybackCacheBoundary>
  );
};
