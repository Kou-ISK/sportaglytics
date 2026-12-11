import { useNotification } from '../../../../contexts/NotificationContext';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useGlobalHotkeys } from '../../../../hooks/useGlobalHotkeys';
import {
  ANNOTATION_TIME_TOLERANCE,
  DEFAULT_FREEZE_DURATION,
  FREEZE_RETRIGGER_GUARD,
  MIN_FREEZE_DURATION,
} from './playlistWindowController.constants';
import { usePlaylistControlsVisibility } from './usePlaylistControlsVisibility';
import { usePlaylistDrawingModeToggle } from './usePlaylistDrawingModeToggle';
import { usePlaylistDrawingTarget } from './usePlaylistDrawingTarget';
import { usePlaylistHotkeyBindings } from './usePlaylistHotkeyBindings';
import { usePlaylistHotkeys } from './usePlaylistHotkeys';
import { usePlaylistPlayback } from './usePlaylistPlayback';
import { usePlaylistSaveRequest } from './usePlaylistSaveRequest';
import { usePlaylistVideoSizing } from './usePlaylistVideoSizing';
import type { PlaylistWindowDataRuntime } from './usePlaylistWindowDataRuntime';
import { useContinuousReversePlayback } from '../../../../hooks/useContinuousReversePlayback';

interface PlaylistWindowInteractionRuntime {
  playback: ReturnType<typeof usePlaylistPlayback>;
  handleToggleDrawingMode: () => void;
}

export const usePlaylistWindowInteractionRuntime = (
  runtime: PlaylistWindowDataRuntime,
): PlaylistWindowInteractionRuntime => {
  const { core, history, selection, exportState, currentItemState } = runtime;
  const { error: showError } = useNotification();

  usePlaylistDrawingTarget({
    viewMode: core.viewMode,
    currentVideoSource2: currentItemState.currentVideoSource2,
    setDrawingTarget: core.setDrawingTarget,
  });

  usePlaylistVideoSizing({
    videoRef: core.videoRef,
    videoRef2: core.videoRef2,
    currentVideoSource: currentItemState.currentVideoSource,
    currentVideoSource2: currentItemState.currentVideoSource2,
    viewMode: core.viewMode,
    setPrimaryCanvasSize: core.setPrimaryCanvasSize,
    setPrimarySourceSize: core.setPrimarySourceSize,
    setPrimaryContentRect: core.setPrimaryContentRect,
    setSecondaryCanvasSize: core.setSecondaryCanvasSize,
    setSecondarySourceSize: core.setSecondarySourceSize,
    setSecondaryContentRect: core.setSecondaryContentRect,
  });

  usePlaylistControlsVisibility({
    isVideoAreaHovered: core.isVideoAreaHovered,
    isPlaying: core.isPlaying,
    isDrawingMode: core.isDrawingMode,
    interactionId: core.videoAreaInteractionId,
    setControlsVisible: core.setControlsVisible,
  });

  const playback = usePlaylistPlayback({
    items: history.items,
    workspaceMode: core.workspaceMode,
    documentGeneration: core.loadQueue.documentGeneration,
    currentIndex: core.currentIndex,
    setCurrentIndex: core.setCurrentIndex,
    isPlaying: core.isPlaying,
    setIsPlaying: core.setIsPlaying,
    isFrozen: core.isFrozen,
    setIsFrozen: core.setIsFrozen,
    currentItem: currentItemState.currentItem,
    currentAnnotation: runtime.annotations.currentAnnotation ?? undefined,
    autoAdvance: core.autoAdvance,
    loopPlaylist: core.loopPlaylist,
    viewMode: core.viewMode,
    currentVideoSource: currentItemState.currentVideoSource,
    currentVideoSource2: currentItemState.currentVideoSource2,
    videoRef: core.videoRef,
    videoRef2: core.videoRef2,
    setCurrentTime: core.setCurrentTime,
    setDuration: core.setDuration,
    volume: core.volume,
    isMuted: core.isMuted,
    setVolume: core.setVolume,
    containerRef: core.containerRef,
    isFullscreen: core.isFullscreen,
    setIsFullscreen: core.setIsFullscreen,
    minFreezeDuration: MIN_FREEZE_DURATION,
    defaultFreezeDuration: DEFAULT_FREEZE_DURATION,
    annotationTimeTolerance: ANNOTATION_TIME_TOLERANCE,
    freezeRetriggerGuard: FREEZE_RETRIGGER_GUARD,
  });

  const handleToggleDrawingMode = usePlaylistDrawingModeToggle({
    isDrawingMode: core.isDrawingMode,
    setIsDrawingMode: core.setIsDrawingMode,
    setIsPlaying: core.setIsPlaying,
  });

  usePlaylistSaveRequest({
    loadedFilePath: core.loadedFilePath,
    handleSavePlaylist: runtime.saveFlow.handleSavePlaylist,
    setCloseAfterSave: core.setCloseAfterSave,
    setSaveDialogOpen: core.setSaveDialogOpen,
  });

  const { startReversePlayback, stopReversePlayback, cancelReversePlayback } =
    useContinuousReversePlayback({
      currentTime: core.currentTime,
      minimumTime: currentItemState.currentItem?.startTime ?? 0,
      onPause: () => {
        if (core.videoRef.current) core.videoRef.current.playbackRate = 1;
        if (core.videoRef2.current) core.videoRef2.current.playbackRate = 1;
        core.setIsPlaying(false);
      },
      onSeek: playback.seekReverse,
      onError: () =>
        showError(
          '逆再生の画像を確認できませんでした。映像を読み直して再試行してください。',
        ),
    });

  // A displayed slider frame may still be awaiting its final paint fence.
  // Start from its confirmed destination only while this key and item own it.
  const reverseRequest = useRef(0);
  const cancelHeldReverse = useCallback(() => {
    reverseRequest.current++;
    cancelReversePlayback();
  }, [cancelReversePlayback]);
  useLayoutEffect(
    () => cancelHeldReverse,
    [
      cancelHeldReverse,
      core.loadQueue.documentGeneration,
      core.workspaceMode,
      currentItemState.currentItem?.endTime,
      core.currentIndex,
      currentItemState.currentItem?.id,
      currentItemState.currentItem?.startTime,
      core.viewMode,
      currentItemState.currentVideoSource,
      currentItemState.currentVideoSource2,
    ],
  );
  useEffect(() => {
    if (core.isPlaying) cancelHeldReverse();
  }, [core.isPlaying, cancelHeldReverse]);
  const hotkeyBindings = usePlaylistHotkeyBindings({
    isPlaying: core.isPlaying,
    handleTogglePlay: playback.handleTogglePlay,
    startReversePlayback: (rate) => {
      const request = ++reverseRequest.current;
      const pending = playback.pendingScrub();
      if (!pending) {
        startReversePlayback(rate);
        return;
      }
      void pending.then((position) => {
        if (position !== null && request === reverseRequest.current)
          startReversePlayback(rate, position);
      });
    },
    stopReversePlayback: cancelHeldReverse,
    finishReversePlayback: () => {
      reverseRequest.current++;
      stopReversePlayback(true);
    },
    handlePrevious: playback.handlePrevious,
    handleNext: playback.handleNext,
    handleDeleteSelected: () => {
      if (core.workspaceMode !== 'studio') selection.deleteSelected();
    },
    handleUndo: runtime.handleUndo,
    handleRedo: runtime.handleRedo,
    handleSavePlaylist: runtime.saveFlow.handleSavePlaylist,
    loadedFilePath: core.loadedFilePath,
    setSaveDialogOpen: core.setSaveDialogOpen,
    setExportDialogOpen: exportState.setExportDialogOpen,
    setViewMode: (value) => {
      if (core.workspaceMode !== 'studio') core.setViewMode(value);
    },
    setIsPlaying: core.setIsPlaying,
    videoRef: core.videoRef,
    videoRef2: core.videoRef2,
  });
  const playlistHotkeys = usePlaylistHotkeys(core.workspaceMode === 'studio');

  useGlobalHotkeys(
    playlistHotkeys,
    hotkeyBindings.hotkeyHandlers,
    hotkeyBindings.keyUpHandlers,
  );

  return {
    playback: {
      ...playback,
      handleScrub: (time: number, final: boolean): void => {
        if (!final) cancelHeldReverse();
        playback.handleScrub(time, final);
      },
      handleSeek: (event: Event, value: number | number[]): void => {
        cancelHeldReverse();
        playback.handleSeek(event, value);
      },
    },
    handleToggleDrawingMode,
  };
};
