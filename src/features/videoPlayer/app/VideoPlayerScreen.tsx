import { ReviewFlagBar } from './components/ReviewFlagBar';
import { useLabelRowNavigation } from './hooks/useLabelRowNavigation';
import { formatSource } from '../../../shared/media/videoSource';
import { getAngleOffset } from '../../../shared/media/mediaTimeline';
import { hasLocalPrimaryClock } from './hooks/packagePlaybackReadiness';
import { useFastForwardFrame } from './hooks/useFastForwardFrame';
import { getTimelineTeamOrder } from '../../../utils/teamOrder';
import { subscribeAnalysisReviewInstances } from './gateways/analysisWindowGateway';
import { useInstanceReview } from './hooks/useInstanceReview';
import { angleIndexForView } from '../../../shared/media/angleView';
import type { VideoViewMode } from '../../../shared/media/angleView';
import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  Box,
  Button,
  MenuItem,
  TextField,
  Stack,
  Typography,
} from '@mui/material';
import {
  AnalysisPanel,
  CodingPanelRuntime,
  type EnhancedCodePanelHandle,
} from '..';
import { useVideoPlayerScreenController } from './hooks/useVideoPlayerScreenController';
import { useLiveCapturePlayback } from './hooks/useLiveCapturePlayback';
import { useSettings } from '../../../hooks/useSettings';
import { useWorkspaceHotkeys } from './hooks/useWorkspaceHotkeys';
import { useActionPreset } from '../../../contexts/ActionPresetContext';
import { ErrorSnackbar } from './components/ErrorSnackbar';
import { SyncAnalysisBackdrop } from './components/SyncAnalysisBackdrop';
import { useSyncMenuHandlers } from './hooks/useSyncMenuHandlers';
import { useTimelineExportImport } from './hooks/useTimelineExportImport';
import { useRawTimelineCsvExport } from '../analysis/hooks/useRawTimelineCsvExport';
import { OnboardingTutorial } from '../../../components/OnboardingTutorial';
import { useHotkeyBindings } from './hooks/useHotkeyBindings';
import { useAngleSyncSession } from './hooks/sync/useAngleSyncSession';
import { useClipSyncCommands } from './hooks/sync/useClipSyncCommands';
import { usePlaylistIntegration } from './hooks/usePlaylistIntegration';
import { VideoPlayerLayout } from './components/VideoPlayerLayout';
import { useAnalysisIntegration } from './hooks/useAnalysisIntegration';
import { useMetadataTeamNames } from './hooks/useMetadataTeamNames';
import { getCommonTimelineLabels } from './utils/getCommonTimelineLabels';
import type { CodeWindowLayout } from '../../../types/settings/coreTypes';
import type { SCLabel } from '../../../types/timeline/sportscode';
import { subscribeCreateVideoPackageMenu } from './gateways/menuEventGateway';
import { useTimelineWindowIntegration } from './hooks/useTimelineWindowIntegration';
import { TimelinePersistenceStatusView } from './components/TimelinePersistenceStatusView';
import { useTimelineActionPresentationSync } from './hooks/useTimelineActionPresentationSync';
import { useReverseAfterScrub } from '../../../hooks/useReverseAfterScrub';
import { useVideoReversePlayback } from './hooks/useVideoReversePlayback';
import { getMinAllowedGlobalTime } from './hooks/useVideoTimeController';
import { useEventDetectionWindowHost } from '../eventDetection/hooks/useEventDetectionWindowHost';
import { useEventDetectionController } from '../eventDetection/hooks/useEventDetectionController';
import { useNotification } from '../../../contexts/NotificationContext';
import {
  loadPackageDirectory,
  releasePackageSessionReservation,
  subscribeToPackageDirectoryOpen,
  toPackageLoadErrorMessage,
} from '../components/Setup/VideoPathSelector/gateway/packageGateway';

export const VideoPlayerScreen = (): React.ReactElement => {
  const [viewMode, setViewMode] = useState<VideoViewMode>('dual');
  const {
    persistenceFeedback,
    timeline,
    timelineRows,
    setTimeline,
    applyTimelineLabels,
    selectedTimelineIdList,
    setSelectedTimelineIdList,
    videoList,
    setVideoList,
    currentTime,
    playbackTime,
    scrubbing,
    maskedScrubAngles,
    pendingScrub,
    seekReverse,
    setCurrentTime,
    setTimelineFilePath,
    collection,
    recordingTargets,
    prepareCapturePair,
    switchTimeline,
    metaDataConfigFilePath,
    setMetaDataConfigFilePath,
    teamNames,
    setTeamNames,
    isFileSelected,
    setIsFileSelected,
    maxSec,
    setMaxSec,
    isVideoPlaying,
    setisVideoPlaying,
    videoPlayBackRate,
    setVideoPlayBackRate,
    syncData,
    setSyncData,
    mediaAngles,
    setMediaAngles,
    syncMode,
    setSyncMode,
    handleCurrentTime,
    setPackagePath,
    packagePath,
    addTimelineData,
    addTimelineDatas,
    addTimelineRow,
    updateTimelineRow,
    moveTimelineRow,
    deleteTimelineRows,
    pasteTimelineItemsToRow,
    synchronizeTimelineActionColors,
    deleteTimelineDatas,
    updateMemo,
    updateTimelineRange,
    updateTimelineItem,
    bulkUpdateTimelineItems,
    duplicateTimelineItem,
    splitTimelineItem,
    mergeTimelineItems,
    resyncAudio,
    resetSync,
    manualSyncFromPlayers,
    cancelManualSync,
    playerForceUpdateKey,
    error,
    setError,
    isAnalyzing,
    syncProgress,
    syncStage,
    performUndo,
    performRedo,
    timelineEditable,
    loadRevision,
    populateCodeRows,
    bindRecordingNote,
    getDocumentId,
    canEditTimeline,
    selectionRequestId,
    applySelectionRequest,
  } = useVideoPlayerScreenController(viewMode === 'dual');
  const reviewDocumentId = getDocumentId();
  const review = useInstanceReview({
    documentId: reviewDocumentId,
    clock: currentTime,
    playing: isVideoPlaying,
    seek: handleCurrentTime,
    setPlaying: setisVideoPlaying,
    revision: loadRevision,
    mediaEnd: maxSec,
    enabled: syncMode !== 'manual',
  });
  useEffect(
    () =>
      subscribeAnalysisReviewInstances((ids) => {
        const byId = new Map(timeline.map((item) => [item.id, item]));
        review.start(
          ids.flatMap((id) => {
            const item = byId.get(id);
            return item ? [item] : [];
          }),
          // The analysis IPC contains IDs only, without a document lease.
        );
      }),
    [review.start, timeline],
  );
  const { notify } = useNotification();
  const liveCapture = useLiveCapturePlayback({
    packagePath,
    currentTime,
    isPlaying: isVideoPlaying,
    maxSec,
    setMediaAngles,
    setVideoList,
    onSeek: handleCurrentTime,
    setPlaying: setisVideoPlaying,
    setRate: setVideoPlayBackRate,
  });

  const [openWizardRequestKey, setOpenWizardRequestKey] = useState(0);

  // This listener belongs to the screen lifecycle, not the setup selector.
  // The selector is intentionally unmounted after a package is loaded, while
  // Finder/Explorer opens must continue to route to this package session.
  const handleExternalPackageOpen = useCallback(
    async (packagePath: string): Promise<void> => {
      try {
        const loadedPackage = await loadPackageDirectory(packagePath);
        setVideoList(loadedPackage.result.videoList);
        setSyncData(loadedPackage.result.syncData);
        setTimelineFilePath(loadedPackage.result.timelinePath);
        setMetaDataConfigFilePath(loadedPackage.result.metaDataConfigFilePath);
        setMediaAngles(loadedPackage.result.mediaAngles ?? []);
        setPackagePath(loadedPackage.result.packagePath ?? packagePath);
        setIsFileSelected(true);
        notify({ message: 'パッケージを開きました', severity: 'success' });
      } catch (error) {
        await releasePackageSessionReservation(packagePath);
        console.error('Failed to open external package:', error);
        notify({
          message: toPackageLoadErrorMessage(error),
          severity: 'error',
        });
      }
    },
    [
      notify,
      setIsFileSelected,
      setMediaAngles,
      setMetaDataConfigFilePath,
      setPackagePath,
      setSyncData,
      setTimelineFilePath,
      setVideoList,
    ],
  );

  useEffect(() => {
    if (!isFileSelected) return undefined;
    return subscribeToPackageDirectoryOpen((packagePath) => {
      void handleExternalPackageOpen(packagePath);
    });
  }, [handleExternalPackageOpen, isFileSelected]);

  useEffect(() => {
    return subscribeCreateVideoPackageMenu(() => {
      setOpenWizardRequestKey((current) => current + 1);
      setIsFileSelected(false);
    });
  }, [setIsFileSelected]);

  useMetadataTeamNames({ metaDataConfigFilePath, setTeamNames });

  // ホットキー設定を読み込み
  const { settings } = useSettings();
  const { activeActions } = useActionPreset();
  const [activeRuntimeCodeWindow, setActiveRuntimeCodeWindow] =
    useState<CodeWindowLayout | null>(null);
  const [recordingLayout, setRecordingLayout] = useState<{labelSession?: string; scope?: string; labelMode:boolean; buttons: CodeWindowLayout['buttons']}>();
  const activeCodeWindow =
    (activeRuntimeCodeWindow ??
      settings.codingPanel?.codeWindows?.find(
        (l) => l.id === settings.codingPanel?.activeCodeWindowId,
      )) ||
    settings.codingPanel?.codeWindows?.[0];

  useTimelineActionPresentationSync({
    activeCodeWindow,
    timeline,
    rows: timelineRows,
    onSynchronize: synchronizeTimelineActionColors,
  });

  const { viewProps: eventDetectionViewProps } = useEventDetectionController({
    mediaAngles,
    timeline,
    maxTime: maxSec,
    activeCodeWindow,
    addTimelineDatas,
  });
  useEventDetectionWindowHost(eventDetectionViewProps);

  const codingPanelRuntimeRef = useRef<EnhancedCodePanelHandle | null>(null);

  const onNativeReverseControls = useCallback(
    (playing: boolean, rate: number): void => {
      setVideoPlayBackRate(rate);
      setisVideoPlaying(playing);
    },
    [setVideoPlayBackRate, setisVideoPlaying],
  );
  const readForwardFrame = useFastForwardFrame(
    syncMode === 'auto' &&
      !liveCapture.timelineState &&
      mediaAngles.length === 1 &&
      hasLocalPrimaryClock(mediaAngles) &&
      getAngleOffset(syncData, 0) === 0
      ? formatSource(mediaAngles[0].clips[0].source)
      : null,
    isVideoPlaying,
  );
  const reverse = useVideoReversePlayback({
    videoList,
    readForwardFrame,
    currentTime,
    minimumTime: getMinAllowedGlobalTime(syncData),
    onPause: () => {
      setVideoPlayBackRate(1);
      setisVideoPlaying(false);
    },
    onSeek: seekReverse,
    onError: () =>
      notify({
        severity: 'error',
        message:
          '逆再生の画像を確認できませんでした。映像を読み直して再試行してください。',
      }),
    onNativeControls: onNativeReverseControls,
  });

  const { startReversePlayback, stopReversePlayback, finishReversePlayback } =
    useReverseAfterScrub(
      pendingScrub,
      reverse.startReversePlayback,
      reverse.stopReversePlayback,
      reverse.finishReversePlayback,
    );

  useEffect(() => {
    if (isVideoPlaying && videoPlayBackRate > 0) stopReversePlayback();
  }, [isVideoPlaying, videoPlayBackRate, stopReversePlayback]);

  const { requestClipSync, changeSyncMode } = useClipSyncCommands({
    captureActive: Boolean(liveCapture.timelineState),
    mediaAngles,
    syncMode,
    setSyncMode,
    setIsVideoPlaying: setisVideoPlaying,
    manualSyncFromPlayers,
  });

  // 手動同期適用ハンドラ
  const handleApplyManualSync = useCallback(async () => {
    await cancelManualSync();
  }, [cancelManualSync]);

  const {
    analysisOpen,
    setAnalysisOpen,
    analysisView,
    setAnalysisView,
    openAnalysisWindow,
    handleJumpToSegment,
    handleCreateAiPlaylist,
  } = useAnalysisIntegration({
    timeline,
    teamNames,
    videoList,
    handleCurrentTime,
    setIsVideoPlaying: setisVideoPlaying,
  });

  const { combinedHotkeys, combinedHandlers, keyUpHandlers } =
    useHotkeyBindings({
      onGoLive: liveCapture.goLive,
      teamNames,
      settingsHotkeys: settings.hotkeys,
      activeActions,
      codeWindowButtons: recordingLayout?.buttons,
      codeWindowScope: recordingLayout?.scope,
      codeWindowLabelsOnly: recordingLayout?.labelMode,
      timelineActionRef: codingPanelRuntimeRef,
      isVideoPlaying,
      videoPlayBackRate,
      setVideoPlayBackRate,
      setIsVideoPlaying: setisVideoPlaying,
      setViewMode,
      startReversePlayback,
      stopReversePlayback,
      finishReversePlayback,
      performUndo,
      performRedo,
      resyncAudio,
      resetSync,
      manualSyncFromPlayers: requestClipSync,
      setSyncMode: changeSyncMode,
      onAnalyze: () => {
        void openAnalysisWindow();
      },
      selectedTimelineIdList,
      deleteTimelineDatas,
      clearSelection: () => setSelectedTimelineIdList([]),
    });

  // グローバルホットキーを登録（ウィンドウフォーカス時のみ有効）
  const workspaceHotkeys = useWorkspaceHotkeys(
    syncMode,
    combinedHotkeys,
    combinedHandlers,
    keyUpHandlers,
    onNativeReverseControls,
    () =>
      notify({
        severity: 'error',
        message:
          '逆再生の停止を確認できませんでした。映像を読み直してください。',
      }),
  );

  useSyncMenuHandlers({
    onResyncAudio: resyncAudio,
    onResetSync: resetSync,
    onManualSync: requestClipSync,
    onSetSyncMode: changeSyncMode,
  });

  useTimelineExportImport({
    timeline, rows: timelineRows, collection, setTimeline, getDocumentId, canEditTimeline,
  });
  useRawTimelineCsvExport({ timeline, teamNames });

  const { handleAddToPlaylist } = usePlaylistIntegration({
    currentTime,
    videoList,
    handleCurrentTime,
    setIsVideoPlaying: setisVideoPlaying,
  });

  const angleSync = useAngleSyncSession(
    {
      mediaAngles,
      syncData,
      initialTime: currentTime,
      metaDataConfigFilePath,
      setMediaAngles,
      setVideoList,
      setSyncData,
      onApplySync: handleApplyManualSync,
      onCancel: () => {
        void cancelManualSync();
      },
    },
    syncMode === 'manual',
    settings.hotkeys,
    angleIndexForView(viewMode),
  );

  const labelRows = useLabelRowNavigation({
    session: isFileSelected && timelineEditable && !angleSync.snapshot && !review.active
      ? recordingLayout?.labelSession : undefined,
    getDocumentId, canEditTimeline, rows: timelineRows, timeline, currentTime,
    selectedIds: selectedTimelineIdList, select: setSelectedTimelineIdList,
    seek: time => handleCurrentTime(new Event('label-row-seek'), time),
  });
  useTimelineWindowIntegration({
    labelNavigation: labelRows.navigation,
    onLabelRows: labelRows.pick,
    onLabelStep: labelRows.step,
    frontTimelineName: collection?.active ?? packagePath?.split(/[\\/]/).pop(),
    reportCollection: collection,
    reportPlaybackBusy: Boolean(isVideoPlaying || review.active),
    persistenceFeedback,
    liveCapture: liveCapture.timelineState,
    onGoLive: liveCapture.goLive,
    isFileSelected,
    timelineEditable,
    timeline,
    rows: timelineRows,
    angleSync: angleSync.snapshot,
    onAngleSyncCommand: angleSync.command,
    onAngleSyncSeekRelative: angleSync.transport.seekRelative,
    maxSec: angleSync.snapshot ? angleSync.maxSec : maxSec,
    currentTime: angleSync.snapshot ? angleSync.currentTime : currentTime,
    isPlaying: angleSync.snapshot
      ? angleSync.transport.playing
      : isVideoPlaying,
    playbackRate: videoPlayBackRate,
    selectedIds: selectedTimelineIdList,
    getDocumentId,
    canEditTimeline,
    selectionRequestId,
    onSelectionRequest: applySelectionRequest,
    teamNames,
    videoSources: videoList,
    hotkeys: workspaceHotkeys,
    hotkeyHandlers: combinedHandlers,
    hotkeyKeyUpHandlers: keyUpHandlers,
    onSeek: (time, mode) =>
      angleSync.snapshot
        ? angleSync.transport.seek(time)
        : handleCurrentTime(new Event('timeline-window-seek'), time, mode),
    onSelectionChange: setSelectedTimelineIdList,
    onDeleteItems: deleteTimelineDatas,
    onUpdateMemo: updateMemo,
    onUpdateRange: updateTimelineRange,
    onUpdateItem: updateTimelineItem,
    onBulkUpdateItems: bulkUpdateTimelineItems,
    onDuplicateItem: duplicateTimelineItem,
    onSplitItem: splitTimelineItem,
    onMergeItems: mergeTimelineItems,
    onCreateItem: (actionName, startTime, endTime, color) =>
      addTimelineData(
        actionName,
        startTime,
        endTime,
        '',
        undefined,
        undefined,
        undefined,
        color,
      ),
    onAddRow: addTimelineRow,
    onUpdateRow: updateTimelineRow,
    onMoveRow: moveTimelineRow,
    onDeleteRows: deleteTimelineRows,
    onPasteItems: pasteTimelineItemsToRow,
    onUndo: performUndo,
    onRedo: performRedo,
    onReviewInstances: (items) => {
      if (!angleSync.snapshot) review.start(items, timeline);
    },
    onAddToPlaylist: (items, source) => void handleAddToPlaylist(items, source),
  });

  const firstTeamName = React.useMemo(
    () => getTimelineTeamOrder(timeline, teamNames)[0],
    [teamNames, timeline],
  );

  const selectedTimelineLabels = React.useMemo<SCLabel[]>(
    () => getCommonTimelineLabels(timeline, selectedTimelineIdList),
    [selectedTimelineIdList, timeline],
  );

  const movieBlocked = Boolean(angleSync.snapshot || liveCapture.timelineState);
  const playCodeWindowMovie = useCallback((items: typeof timeline) => {
    if (movieBlocked || codingPanelRuntimeRef.current?.isRecording) return false;
    review.start(items, timeline);
    return true;
  }, [movieBlocked, review.start, timeline]);

  const handleCodingWindowHotkeyKeyDown = useCallback(
    (hotkeyId: string): void => {
      combinedHandlers[hotkeyId]?.();
    },
    [combinedHandlers],
  );

  const handleCodingWindowHotkeyKeyUp = useCallback(
    (hotkeyId: string): void => {
      keyUpHandlers[hotkeyId as keyof typeof keyUpHandlers]?.();
    },
    [keyUpHandlers],
  );

  return (
    <Box
      sx={{
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
        minWidth: 0,
        overflow: 'hidden',
      }}
    >
      <TimelinePersistenceStatusView feedback={persistenceFeedback} />
      {isFileSelected && collection && (
        <TextField
          select
          size="small"
          label="表示するタイムライン"
          value={collection.active}
          disabled={
            !timelineEditable ||
            isVideoPlaying ||
            Boolean(
              review.active || angleSync.snapshot || liveCapture.timelineState,
            )
          }
          onChange={(event) => {
            if (codingPanelRuntimeRef.current?.isRecording) {
              notify({
                message:
                  '記録中の場面を終了してからタイムラインを切り替えてください。',
                severity: 'warning',
              });
              return;
            }
            if (codingPanelRuntimeRef.current?.hasUnsavedWriters) {
              notify({
                message:
                  '追加の記録窓に戻り、編集を保存してからタイムラインを切り替えてください。',
                severity: 'warning',
              });
              return;
            }
            switchTimeline(event.target.value);
          }}
        >
          {collection.timelines.map(({ name }) => (
            <MenuItem key={name} value={name}>
              {name}
            </MenuItem>
          ))}
        </TextField>
      )}
      {review.active && (
        <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1 }}>
          <Typography
            role="status"
            variant="caption"
            title={review.active.items[review.active.index].actionName}
            data-review-instance-id={review.active.items[review.active.index].id}
          >
            映像レビュー {review.active.index + 1} /{' '}
            {review.active.items.length}
          </Typography>
          <ReviewFlagBar
            prefs={settings.reviewFlags}
            timeline={timeline}
            setTimeline={setTimeline}
            currentClip={review.currentClip}
            editable={() => !movieBlocked && timelineEditable && canEditTimeline() &&
              !codingPanelRuntimeRef.current?.isRecording && reviewDocumentId === getDocumentId()}
            reserved={combinedHotkeys}
          />
          <Button size="small" onClick={review.stop}>
            レビューを終了
          </Button>
        </Stack>
      )}
      <VideoPlayerLayout
        livePlaybackEnd={liveCapture.timelineState?.availableEndSeconds}
        openWizardRequestKey={openWizardRequestKey}
        isFileSelected={isFileSelected}
        videoList={videoList}
        isVideoPlaying={isVideoPlaying}
        videoPlayBackRate={videoPlayBackRate}
        currentTime={currentTime}
        playbackTime={playbackTime}
        scrubbing={scrubbing}
        maskedScrubAngles={maskedScrubAngles}
        setCurrentTime={setCurrentTime}
        setisVideoPlaying={setisVideoPlaying}
        setVideoPlayBackRate={setVideoPlayBackRate}
        setMaxSec={setMaxSec}
        handleCurrentTime={handleCurrentTime}
        maxSec={maxSec}
        syncData={syncData}
        syncMode={syncMode}
        playerForceUpdateKey={playerForceUpdateKey}
        viewMode={viewMode}
        setVideoList={setVideoList}
        setIsFileSelected={setIsFileSelected}
        setTimelineFilePath={setTimelineFilePath}
        setPackagePath={setPackagePath}
        setMetaDataConfigFilePath={setMetaDataConfigFilePath}
        setSyncData={setSyncData}
        mediaAngles={mediaAngles}
        setMediaAngles={setMediaAngles}
        angleSync={angleSync}
      />
      <CodingPanelRuntime
        ref={codingPanelRuntimeRef}
        recordingTargets={recordingTargets}
        onMovie={playCodeWindowMovie}
        prepareCapturePair={prepareCapturePair}
        captureSource={liveCapture.captureSource}
        codingSeekPending={scrubbing}
        codingDiscontinuity={scrubbing || videoPlayBackRate < 0}
        codingTime={
          isFileSelected && timelineEditable && !angleSync.snapshot
            ? currentTime
            : null
        }
        timelineRows={timelineRows}
        timeline={isFileSelected && timelineEditable ? timeline : undefined}
        documentEditable={timelineEditable}
        documentRevision={loadRevision}
        codingDuration={liveCapture.timelineState ? undefined : maxSec}
        populateCodeRows={populateCodeRows}
        bindRecordingNote={bindRecordingNote}
        addTimelineData={addTimelineData}
        teamNames={teamNames}
        firstTeamName={firstTeamName}
        selectedIds={selectedTimelineIdList}
        selectedTimelineLabels={selectedTimelineLabels}
        onApplyLabels={applyTimelineLabels}
        windowHotkeys={combinedHotkeys}
        onHotkeyKeyDown={handleCodingWindowHotkeyKeyDown}
        onHotkeyKeyUp={handleCodingWindowHotkeyKeyUp}
        onActiveLayoutChange={setActiveRuntimeCodeWindow}
        labelNavigation={labelRows.navigation}
        onLabelStep={labelRows.step}
        onRecordingLayoutChange={setRecordingLayout}
      />
      <AnalysisPanel
        open={analysisOpen}
        onClose={() => setAnalysisOpen(false)}
        view={analysisView}
        onViewChange={setAnalysisView}
        timeline={timeline}
        teamNames={teamNames}
        onReviewInstances={(items) => {
          if (!angleSync.snapshot) {
            review.start(items, timeline);
            setAnalysisOpen(false);
          }
        }}
        onJumpToSegment={handleJumpToSegment}
        onCreateAiPlaylist={handleCreateAiPlaylist}
      />

      <ErrorSnackbar error={error} onClose={() => setError(null)} />
      <SyncAnalysisBackdrop
        open={isAnalyzing}
        progress={syncProgress}
        stage={syncStage}
      />
      <OnboardingTutorial />
    </Box>
  );
};
