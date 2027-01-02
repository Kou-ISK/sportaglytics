import { useMemo } from 'react';
import { useOrganizerRows } from './useOrganizerRows';
import { getPlaylistExportSelection } from '../../domain/playlistExportContent';
import { organizerGroups } from '../../domain/organizerRows';
import { useClipExportTextPreview } from '../../../../shared/clipExport/useClipExportTextPreview';
import { buildPlaylistTextClips } from '../../utils/playlistClipExportBuilder';
import { usePlaylistSorter } from './usePlaylistSorter';
import { usePlaylistInstanceAngles } from './usePlaylistInstanceAngles';
import {
  buildPlaylistDialogsSection,
  buildPlaylistHeaderSection,
  buildPlaylistItemSection,
  buildPlaylistNowPlayingSection,
  buildPlaylistOrganizerSection,
  buildPlaylistVideoAreaSection,
} from './playlistWindowControllerSections';
import type { usePlaylistAnnotations } from './usePlaylistAnnotations';
import type { usePlaylistCurrentItem } from './usePlaylistCurrentItem';
import type { usePlaylistDialogHandlers } from './usePlaylistDialogHandlers';
import type { usePlaylistDndSensors } from './usePlaylistDndSensors';
import type { usePlaylistExportState } from './usePlaylistExportState';
import type { usePlaylistHistory } from './usePlaylistHistory';
import type { usePlaylistItemOperations } from './usePlaylistItemOperations';
import type { usePlaylistNotes } from './usePlaylistNotes';
import type { usePlaylistPlayback } from './usePlaylistPlayback';
import type { usePlaylistSaveFlow } from './usePlaylistSaveFlow';
import type { usePlaylistSelection } from './usePlaylistSelection';
import type { usePlaylistVideoControlsState } from './usePlaylistVideoControlsState';
import type { usePlaylistWindowCoreState } from './usePlaylistWindowCoreState';
import type { usePlaylistWindowExportFlow } from './usePlaylistWindowExportFlow';
import type { usePlaylistWindowMenuActions } from './usePlaylistWindowMenuActions';

interface UsePlaylistWindowSectionsParams {
  core: ReturnType<typeof usePlaylistWindowCoreState>;
  history: ReturnType<typeof usePlaylistHistory>;
  selection: ReturnType<typeof usePlaylistSelection>;
  currentItemState: ReturnType<typeof usePlaylistCurrentItem>;
  annotations: ReturnType<typeof usePlaylistAnnotations>;
  videoControls: ReturnType<typeof usePlaylistVideoControlsState>;
  playback: ReturnType<typeof usePlaylistPlayback>;
  notes: ReturnType<typeof usePlaylistNotes>;
  menuActions: ReturnType<typeof usePlaylistWindowMenuActions>;
  exportState: ReturnType<typeof usePlaylistExportState>;
  exportFlow: ReturnType<typeof usePlaylistWindowExportFlow>;
  dialogHandlers: ReturnType<typeof usePlaylistDialogHandlers>;
  saveFlow: ReturnType<typeof usePlaylistSaveFlow>;
  itemOperations: ReturnType<typeof usePlaylistItemOperations>;
  sensors: ReturnType<typeof usePlaylistDndSensors>;
  handleToggleDrawingMode: () => void;
  defaultFreezeDuration: number;
}

export const usePlaylistWindowSections = ({
  core,
  history,
  selection,
  currentItemState,
  annotations,
  videoControls,
  playback,
  notes,
  menuActions,
  exportState,
  exportFlow,
  dialogHandlers,
  saveFlow,
  itemOperations,
  sensors,
  handleToggleDrawingMode,
  defaultFreezeDuration,
}: UsePlaylistWindowSectionsParams) => {
  const selectItem: typeof selection.selectWithModifiers = (...args) => {
    playback.clearRowScope();
    selection.selectWithModifiers(...args);
  };
  const instanceAngles = usePlaylistInstanceAngles({
    currentItem: currentItemState.currentItem,
    setItems: history.setItems,
    setViewMode: core.setViewMode,
    setDirty: core.setHasUnsavedChanges,
  });
  const header = buildPlaylistHeaderSection({
    playlistName: core.playlistName,
    hasUnsavedChanges: core.hasUnsavedChanges,
    exportInProgress: Boolean(exportFlow.exportProgress),
    hasDualSources: core.videoSources.length >= 2,
    anchorEl: menuActions.anchorEl,
    onMenuOpen: menuActions.handleMenuOpen,
    onMenuClose: menuActions.handleMenuClose,
    onSaveClick: menuActions.handleSaveClick,
    onLoadClick: menuActions.handleLoadPlaylist,
    onViewModeChange: core.setViewMode,
    workspaceMode: core.workspaceMode,
    onWorkspaceModeChange: core.setWorkspaceMode,
    inspectorVisible: core.inspectorVisible,
    onInspectorToggle: () => core.setInspectorVisible((visible) => !visible),
    setSaveDialogOpen: core.setSaveDialogOpen,
    setExportDialogOpen: exportState.setExportDialogOpen,
  });

  const videoArea = buildPlaylistVideoAreaSection({
    slide: currentItemState.currentItem?.slide,
    currentVideoSource: currentItemState.currentVideoSource,
    currentVideoSource2: currentItemState.currentVideoSource2,
    viewMode: core.viewMode,
    isDrawingMode: core.isDrawingMode,
    drawingTarget: core.drawingTarget,
    onDrawingTargetChange: core.setDrawingTarget,
    annotationCanvasRefPrimary: core.annotationCanvasRefPrimary,
    annotationCanvasRefSecondary: core.annotationCanvasRefSecondary,
    primaryCanvasSize: core.primaryCanvasSize,
    secondaryCanvasSize: core.secondaryCanvasSize,
    primaryContentRect: core.primaryContentRect,
    secondaryContentRect: core.secondaryContentRect,
    currentAnnotation: annotations.currentAnnotation,
    defaultFreezeDuration,
    onObjectsChange: annotations.handleAnnotationObjectsChange,
    onFreezeDurationChange: annotations.handleFreezeDurationChange,
    currentTime: core.currentTime,
    videoRef: core.videoRef,
    videoRef2: core.videoRef2,
    hasItems: history.items.length > 0,
    controlsVisible: core.controlsVisible,
    scrubOwnerKey: JSON.stringify([
      currentItemState.currentItem?.id,
      currentItemState.currentVideoSource,
      currentItemState.currentVideoSource2,
      core.viewMode,
      videoControls.sliderMin,
      videoControls.sliderMax,
    ]),
    sliderMin: videoControls.sliderMin,
    sliderMax: videoControls.sliderMax,
    marks: videoControls.marks,
    isPlaying: core.isPlaying,
    isFrozen: core.isFrozen,
    autoAdvance: core.autoAdvance,
    loopPlaylist: core.loopPlaylist,
    isMuted: core.isMuted,
    volume: core.volume,
    isFullscreen: core.isFullscreen,
    onSeek: (_, value) => {
      if (typeof value === 'number') playback.handleScrub(value, false);
    },
    onSeekCommitted: (time) => {
      playback.handleScrub(time, true);
      videoControls.handleSeekCommitted();
    },
    onPrevious: playback.handlePrevious,
    onTogglePlay: playback.handleTogglePlay,
    onNext: playback.handleNext,
    onToggleAutoAdvance: videoControls.handleToggleAutoAdvance,
    onToggleLoop: videoControls.handleToggleLoop,
    onToggleDrawingMode: handleToggleDrawingMode,
    onToggleMute: videoControls.handleToggleMute,
    onVolumeChange: playback.handleVolumeChange,
    onToggleFullscreen: playback.handleToggleFullscreen,
    onVideoAreaHoverChange: core.setIsVideoAreaHovered,
    onVideoAreaInteraction: () =>
      core.setVideoAreaInteractionId((previous) => previous + 1),
    height: '100%',
  });

  const itemSection = buildPlaylistItemSection({
    items: history.items,
    currentIndex: core.currentIndex,
    selectedItemIds: selection.selectedItemIds,
    sensors,
    onDragEnd: itemOperations.handleDragEnd,
    onRemove: itemOperations.handleRemoveItem,
    onPlay: playback.handlePlayItem,
    onEditNote: notes.handleEditNote,
    onToggleSelect: selection.toggleSelect,
  });

  const nowPlaying = buildPlaylistNowPlayingSection({
    currentItem: currentItemState.currentItem,
    isFrozen: core.isFrozen,
    currentIndex: core.currentIndex,
    totalCount: history.items.length,
    currentAnnotation: annotations.currentAnnotation,
  });

  const sorter = usePlaylistSorter({
    items: history.items,
    currentIndex: core.currentIndex,
    selectedItemIds: selection.selectedItemIds,
    onSelectItem: selectItem,
    onPlayItem: playback.handlePlayItem,
    onDeleteSelected: selection.deleteSelected,
    onReorder: itemOperations.handleReorder,
    onUpdateNote: notes.updateNote,
  });

  const rowEditing = useOrganizerRows({ core, history, selection, exportState }, playback.handlePlayRow);
  const organizer = { ...buildPlaylistOrganizerSection({
    items: rowEditing.document.items,
    rows: rowEditing.document.rows ?? [],
    currentIndex: core.currentIndex,
    selectedItemIds: selection.selectedItemIds,
    onSelectItem: selectItem,
    onPlayItem: playback.handlePlayItem,
  }), actions: rowEditing.actions };
  const { items: sourceItems, hasVideo, availableSlideCount } = useMemo(() => getPlaylistExportSelection(
    history.items, selection.selectedItems, exportState.exportScope, exportState.content.includeSlides,
  ), [history.items, selection.selectedItems, exportState.exportScope, exportState.content.includeSlides]);
  const rowSummary = useMemo(() => {
    const videoIds = new Set(sourceItems.filter((item) => !item.slide).map((item) => item.id));
    return organizerGroups(sourceItems, core.playlistRows)
      .filter((group) => group.itemIds.length > 0)
      .map((group) => ({
        id: group.id, name: group.name, count: group.itemIds.length,
        hasVideo: group.itemIds.some((id) => videoIds.has(id)),
      }));
  }, [sourceItems, core.playlistRows]);

  const previewClips = useMemo(
    () => exportState.exportDialogOpen
      ? buildPlaylistTextClips(sourceItems, history.items, core.playlistRows)
      : [],
    [exportState.exportDialogOpen, sourceItems, history.items, core.playlistRows],
  );
  const textPreview = useClipExportTextPreview({
    open: exportState.exportDialogOpen,
    clips: previewClips,
    videoSources: core.videoSources,
    angleOption: exportState.angleOption,
    selectedAngleIndex: exportState.selectedAngleIndex,
    overlayChoice: exportState.overlayChoice,
    overlaySettings: exportState.overlaySettings,
  });
  const dialogs = buildPlaylistDialogsSection({
    textPreview,
    saveDialogOpen: core.saveDialogOpen,
    onCloseSaveDialog: dialogHandlers.handleCloseSaveDialog,
    onSavePlaylistAs: saveFlow.handleSavePlaylistAs,
    playlistName: core.playlistName,
    playlistType: core.playlistType,
    closeAfterSave: core.closeAfterSave,
    exportDialogOpen: exportState.exportDialogOpen,
    onCloseExportDialog: dialogHandlers.handleCloseExportDialog,
    onExportPlaylist: exportFlow.handleExportPlaylist,
    exportFileName: exportState.exportFileName,
    setExportFileName: exportState.setExportFileName,
    exportScope: exportState.exportScope,
    setExportScope: exportState.setExportScope,
    selectedCount: selection.selectedCount,
    rowSummary,
    content: exportState.content,
    setContent: exportState.setContent,
    availableSlideCount,
    hasVideo,
    outputItemCount: sourceItems.length,
    visibleCamera: core.viewMode === 'angle1' && currentItemState.currentVideoSource
      ? 0 : core.viewMode === 'angle2' && currentItemState.currentVideoSource2 ? 1 : undefined,
    hasParallelViews: sourceItems.some(item => !item.slide && !!item.parallelViews),
    exportMode: exportState.exportMode,
    setExportMode: exportState.setExportMode,
    angleOption: exportState.angleOption,
    setAngleOption: exportState.setAngleOption,
    videoSources: core.videoSources,
    selectedAngleIndex: exportState.selectedAngleIndex,
    setSelectedAngleIndex: exportState.setSelectedAngleIndex,
    overlayChoice: exportState.overlayChoice,
    onOverlayChoice: exportState.chooseOverlay,
    notePreview: sourceItems
      .filter((item) => !item.slide && item.note)
      .map((item) => `${item.actionName}: ${item.note}`)
      .join('\n\n'),
    overlaySettings: exportState.overlaySettings,
    setOverlaySettings: exportState.setOverlaySettings,
    exportInProgress: Boolean(exportFlow.exportProgress),
    noteDialogOpen: notes.noteDialogOpen,
    onCloseNoteDialog: dialogHandlers.handleCloseNoteDialog,
    onSaveNote: notes.handleSaveNote,
    initialNote: currentItemState.editingItem?.note ?? '',
    itemName: currentItemState.editingItem?.actionName || '',
    saveProgress: core.saveProgress,
  });

  return {
    header,
    videoArea,
    itemSection,
    nowPlaying,
    sorter,
    organizer,
    inspector: {
      onPause: () => { if(core.isPlaying) playback.handleTogglePlay(); },
      onDefaultAngleChange: instanceAngles.setDefaultAngle,
      item: currentItemState.currentItem,
      annotation: annotations.currentAnnotation,
      width: core.inspectorWidth,
      onEditNote: notes.handleEditNote,
      onUpdateNote: notes.updateNote,
      onPlay: (itemId: string) => playback.handlePlayItem(itemId),
    },
    shell: {
      workspaceMode: core.workspaceMode,
      workspaceRatio: core.workspaceRatio,
      onWorkspaceRatioChange: core.setWorkspaceRatio,
      inspectorVisible: core.inspectorVisible,
      inspectorWidth: core.inspectorWidth,
    },
    dialogs,
  };
};
