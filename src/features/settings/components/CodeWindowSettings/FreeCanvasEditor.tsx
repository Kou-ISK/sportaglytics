import { preserveLockedPositions } from '../../../../types/settings/lockedPosition';
import { NativeDraftLinkPaths } from './NativeDraftLinkPaths';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Box, IconButton, Stack, Tooltip } from '@mui/material';
import LinkIcon from '@mui/icons-material/Link';
import LinkOffIcon from '@mui/icons-material/LinkOff';
import FilterCenterFocusIcon from '@mui/icons-material/FilterCenterFocus';
import AddIcon from '@mui/icons-material/Add';
import LabelIcon from '@mui/icons-material/Label';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../types/settings/coreTypes';
import { FreeCanvasContextMenu } from './FreeCanvasContextMenu';
import { FreeCanvasCustomActionDialog } from './FreeCanvasCustomActionDialog';
import { FreeCanvasCustomLabelDialog } from './FreeCanvasCustomLabelDialog';
import { useFreeCanvasButtonCreation } from './hooks/useFreeCanvasButtonCreation';
import { useFreeCanvasHistoryAndShortcuts } from './hooks/useFreeCanvasHistoryAndShortcuts';
import { useFreeCanvasInteractions } from './hooks/useFreeCanvasInteractions';
import {
  renderCanvasDraggingLink,
  renderCanvasLinks,
} from './freeCanvasLinkRenderers';
import { FreeCanvasStage } from './FreeCanvasStage';

interface FreeCanvasEditorProps {
  layout: CodeWindowLayout;
  onLayoutChange: (layout: CodeWindowLayout) => void;
  selectedButtonIds: string[];
  onSelectButtons: (ids: string[]) => void;
  availableActions: string[];
  availableLabelGroups: Array<{ groupName: string; options: string[] }>;
  showLinks?: boolean;
  onInspectButton?: (button: CodeWindowButton) => void;
  showCreationToolbar?: boolean;
  creationToolbarTargetId?: string;
  copyButtonsRef?: React.Ref<(ids: string[]) => boolean>;
  externalHistoryCommitRef?: React.Ref<(next: CodeWindowLayout) => void>;
}

export const FreeCanvasEditor: React.FC<FreeCanvasEditorProps> = ({
  layout,
  onLayoutChange: commitLayout,
  selectedButtonIds,
  onSelectButtons,
  availableActions,
  availableLabelGroups,
  showLinks = true,
  onInspectButton,
  showCreationToolbar = false,
  creationToolbarTargetId,
  copyButtonsRef,
  externalHistoryCommitRef,
}) => {
  const onLayoutChange = useCallback((next:CodeWindowLayout) =>
    commitLayout(preserveLockedPositions(layout,next)), [commitLayout,layout]);
  const gridSize = 10;
  const canvasRef = useRef<HTMLDivElement>(null);
  const [creationToolbarTarget, setCreationToolbarTarget] =
    useState<HTMLElement | null>(null);
  // A temporary view preference only. Never interpret a native enum.
  const [linkView, setLinkView] = useState<'all' | 'selection' | 'none'>('all');
  const hasLinks = !!(layout.buttonLinks?.length || layout.nativeDraft?.links.length);
  const view = hasLinks && showCreationToolbar ? linkView : 'all';
  const linkTitle = view === 'all' ? 'リンク表示・すべて（選択分に切替）' :
    view === 'selection' ? 'リンク表示・選択分（非表示に切替）' : 'リンク表示・なし（すべてに切替）';
  const selection = view === 'selection' ? new Set(selectedButtonIds) : undefined;
  const selectedPrimaryId = selectedButtonIds[0] ?? null;

  const { selectedLinkId, setSelectedLinkId, updateLayoutWithHistory, copyButtons, pasteButtons } =
    useFreeCanvasHistoryAndShortcuts({
      layout,
      selectedButtonIds,
      onLayoutChange,
      onSelectButtons,
    });

  React.useImperativeHandle(copyButtonsRef, () => copyButtons, [copyButtons]);
  React.useImperativeHandle(
    externalHistoryCommitRef,
    () => (next: CodeWindowLayout) => updateLayoutWithHistory(next, layout),
    [layout, updateLayoutWithHistory],
  );

  const getCanvasPosition = useCallback(
    (event: React.MouseEvent | MouseEvent): { x: number; y: number } => {
      if (!canvasRef.current) return { x: 0, y: 0 };
      const rect = canvasRef.current.getBoundingClientRect();
      return {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
    },
    [],
  );

  const {
    contextMenu,
    customActionDialogOpen,
    customActionName,
    customLabelDialogOpen,
    customLabelGroup,
    customLabelValue,
    setCustomActionDialogOpen,
    setCustomActionName,
    setCustomLabelDialogOpen,
    setCustomLabelGroup,
    setCustomLabelValue,
    handleContextMenu,
    handleCloseContextMenu,
    handleAddButton,
    handleOpenCustomActionDialog,
    handleOpenCustomLabelDialog,
    handleConfirmCustomAction,
    handleConfirmCustomLabel,
  } = useFreeCanvasButtonCreation({
    layout,
    onSelectButtons,
    updateLayoutWithHistory,
    getCanvasPosition,
    gridSize,
  });

  const {
    dragMode,
    draggedButton,
    linkEndPos,
    linkStartButton,
    linkType,
    rangeSelectionBox,
    handleButtonMouseDown,
    handleButtonRightMouseDown,
    handleCanvasMouseDown,
    handleCanvasClick,
    handleDeleteButton,
    handleMouseMove,
    handleMouseUp,
    handleSelectLink,
  } = useFreeCanvasInteractions({
    canvasRef,
    gridSize,
    layout,
    selectedButtonIds,
    onLayoutChange,
    onSelectButtons,
    setSelectedLinkId,
    updateLayoutWithHistory,
    getCanvasPosition,
  });

  useEffect(() => {
    if (!creationToolbarTargetId) {
      setCreationToolbarTarget(null);
      return;
    }
    setCreationToolbarTarget(document.getElementById(creationToolbarTargetId));
  }, [creationToolbarTargetId]);

  const creationToolbar = showCreationToolbar ? (
    <Stack direction="row" spacing={0.25}>
      <Tooltip title="アクションボタンを追加">
        <IconButton
          size="small"
          onClick={() => handleOpenCustomActionDialog({ x: 20, y: 20 })}
          aria-label="アクションボタンを追加"
        >
          <AddIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <Tooltip title="ラベルボタンを追加">
        <IconButton
          size="small"
          color="secondary"
          onClick={() => handleOpenCustomLabelDialog({ x: 20, y: 20 })}
          aria-label="ラベルボタンを追加"
        >
          <LabelIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      {showLinks && hasLinks && (
        <Tooltip title={linkTitle}>
          <IconButton size="small" aria-label={linkTitle} onClick={() => {
            setSelectedLinkId(null);
            setLinkView(view === 'all' ? 'selection' : view === 'selection' ? 'none' : 'all');
          }}>
            {view === 'all' ? <LinkIcon fontSize="small" /> :
              view === 'selection' ? <FilterCenterFocusIcon fontSize="small" /> : <LinkOffIcon fontSize="small" />}
          </IconButton>
        </Tooltip>
      )}
    </Stack>
  ) : null;

  return (
    <Box sx={{ position: 'relative', width: layout.canvasWidth }}>
      {creationToolbarTarget && creationToolbar
        ? createPortal(creationToolbar, creationToolbarTarget)
        : creationToolbarTargetId
          ? null
          : creationToolbar}
      <FreeCanvasStage
        canvasRef={canvasRef}
        layout={layout}
        dragMode={dragMode}
        draggedButton={draggedButton}
        linkStartButton={linkStartButton}
        selectedButtonIds={selectedButtonIds}
        rangeSelectionBox={rangeSelectionBox}
        links={
          <>
            {showLinks && view !== 'none' && <NativeDraftLinkPaths layout={layout} selection={selection} />}
            {renderCanvasLinks({
              layout,
              showLinks: showLinks && view !== 'none',
              selection,
              selectedLinkId,
              selectedPrimaryId,
              onSelectLink: handleSelectLink,
            })}
          </>
        }
        draggingLink={renderCanvasDraggingLink({
          linkStartButton,
          linkEndPos,
          linkType,
        })}
        onCanvasMouseDown={handleCanvasMouseDown}
        onCanvasClick={handleCanvasClick}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onContextMenu={handleContextMenu}
        onButtonMouseDown={handleButtonMouseDown}
        onButtonRightMouseDown={handleButtonRightMouseDown}
        onButtonInspect={onInspectButton}
        onDeleteButton={handleDeleteButton}
      />

      <FreeCanvasContextMenu
        contextMenu={contextMenu}
        pasteButtons={pasteButtons}
        availableActions={availableActions}
        availableLabelGroups={availableLabelGroups}
        onClose={handleCloseContextMenu}
        onAddAction={(action) => handleAddButton('action', action)}
        onAddLabel={(groupName, option) =>
          handleAddButton('label', groupName, option)
        }
        onOpenCustomAction={handleOpenCustomActionDialog}
        onOpenCustomLabel={handleOpenCustomLabelDialog}
      />

      <FreeCanvasCustomActionDialog
        open={customActionDialogOpen}
        onClose={() => setCustomActionDialogOpen(false)}
        actionName={customActionName}
        onActionNameChange={setCustomActionName}
        onConfirm={handleConfirmCustomAction}
      />

      <FreeCanvasCustomLabelDialog
        open={customLabelDialogOpen}
        onClose={() => setCustomLabelDialogOpen(false)}
        labelGroup={customLabelGroup}
        labelValue={customLabelValue}
        onLabelGroupChange={setCustomLabelGroup}
        onLabelValueChange={setCustomLabelValue}
        onConfirm={handleConfirmCustomLabel}
      />
    </Box>
  );
};
