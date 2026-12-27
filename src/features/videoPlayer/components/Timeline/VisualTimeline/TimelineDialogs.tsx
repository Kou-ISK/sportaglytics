import type { ClipExportTextOptionsProps } from '../../../../../components/ui/composites/ClipExportTextOptionsView';
import React from 'react';
import { TimelineData } from '../../../../../types/timeline/core';
import type {
  ClipExportAngleOption,
  ClipExportMode,
  ClipExportScope,
} from '../../../../../shared/clipExport/clipExportTypes';
import { TimelineEditDialog, TimelineEditDraft } from './TimelineEditDialog';
import { TimelineContextMenu } from './TimelineContextMenu';
import { TimelineLabelDialog } from './TimelineLabelDialog';
import { TimelineClipExportDialog } from './TimelineClipExportDialog';

interface TimelineDialogsProps extends ClipExportTextOptionsProps {
  editingDraft: TimelineEditDraft | null;
  onDialogChange: (changes: Partial<TimelineEditDraft>) => void;
  onCloseDialog: () => void;
  onDeleteSingle: () => void;
  onSaveDialog: (labels?: TimelineEditDraft['labels']) => void;
  contextMenu: {
    position: { top: number; left: number };
    itemId: string;
  } | null;
  onCloseContextMenu: () => void;
  onContextMenuEdit: () => void;
  onContextMenuDelete: () => void;
  onStripContents?: () => void;
  onContextMenuJumpTo: () => void;
  onContextMenuDuplicate: () => void;
  onSplit?: () => void;
  onMerge?: () => void;
  canSplit?: boolean;
  canMerge?: boolean;
  onAddToPlaylist?: (items: TimelineData[]) => void;
  timeline: TimelineData[];
  selectedIds: string[];
  labelDialogOpen: boolean;
  labelGroup: string;
  labelName: string;
  onLabelGroupChange: (value: string) => void;
  onLabelNameChange: (value: string) => void;
  onCloseLabelDialog: () => void;
  onApplyLabel: () => void;
  clipDialogOpen: boolean;
  onCloseClipDialog: () => void;
  onExportClips: () => void;
  exportScope: ClipExportScope;
  setExportScope: React.Dispatch<React.SetStateAction<ClipExportScope>>;
  exportMode: ClipExportMode;
  setExportMode: React.Dispatch<React.SetStateAction<ClipExportMode>>;
  exportFileName: string;
  setExportFileName: React.Dispatch<React.SetStateAction<string>>;
  angleOption: ClipExportAngleOption;
  setAngleOption: React.Dispatch<React.SetStateAction<ClipExportAngleOption>>;
  selectedAngleIndex: number;
  setSelectedAngleIndex: React.Dispatch<React.SetStateAction<number>>;
  videoSources?: string[];
  primarySource?: string;
  secondarySource?: string;
  setPrimarySource: React.Dispatch<React.SetStateAction<string | undefined>>;
  setSecondarySource: React.Dispatch<React.SetStateAction<string | undefined>>;
}

export const TimelineDialogs: React.FC<TimelineDialogsProps> = ({
  editingDraft,
  onDialogChange,
  onCloseDialog,
  onDeleteSingle,
  onSaveDialog,
  contextMenu,
  onCloseContextMenu,
  onContextMenuEdit,
  onContextMenuDelete,
  onStripContents,
  onContextMenuJumpTo,
  onContextMenuDuplicate,
  onSplit,
  onMerge,
  canSplit,
  canMerge,
  onAddToPlaylist,
  timeline,
  selectedIds,
  labelDialogOpen,
  labelGroup,
  labelName,
  onLabelGroupChange,
  onLabelNameChange,
  onCloseLabelDialog,
  onApplyLabel,
  clipDialogOpen,
  overlayChoice,
  onOverlayChoice,
  overlaySettings,
  setOverlaySettings,
  notePreview,
  textPreview,
  onCloseClipDialog,
  onExportClips,
  exportScope,
  setExportScope,
  exportMode,
  setExportMode,
  exportFileName,
  setExportFileName,
  angleOption,
  setAngleOption,
  selectedAngleIndex,
  setSelectedAngleIndex,
  videoSources,
  primarySource,
  secondarySource,
  setPrimarySource,
  setSecondarySource,
}) => {
  const handleAddToPlaylist = onAddToPlaylist
    ? () => {
        const items = timeline.filter((item) => selectedIds.includes(item.id));
        if (items.length > 0) {
          onAddToPlaylist(items);
        }
      }
    : undefined;

  return (
    <>
      <TimelineEditDialog
        draft={editingDraft}
        open={Boolean(editingDraft)}
        timeline={timeline}
        onChange={onDialogChange}
        onClose={onCloseDialog}
        onDelete={onDeleteSingle}
        onSave={onSaveDialog}
      />

      <TimelineContextMenu
        anchorPosition={contextMenu?.position || null}
        onClose={onCloseContextMenu}
        onEdit={onContextMenuEdit}
        onDelete={onContextMenuDelete}
        onStripContents={onStripContents}
        onJumpTo={onContextMenuJumpTo}
        onDuplicate={onContextMenuDuplicate}
        onSplit={onSplit}
        onMerge={onMerge}
        canSplit={canSplit}
        canMerge={canMerge}
        onAddToPlaylist={handleAddToPlaylist}
        selectedCount={selectedIds.length}
      />

      <TimelineLabelDialog
        open={labelDialogOpen}
        selectedCount={selectedIds.length}
        labelGroup={labelGroup}
        labelName={labelName}
        onLabelGroupChange={onLabelGroupChange}
        onLabelNameChange={onLabelNameChange}
        onClose={onCloseLabelDialog}
        onApply={onApplyLabel}
      />

      <TimelineClipExportDialog
        open={clipDialogOpen}
        overlayChoice={overlayChoice}
        onOverlayChoice={onOverlayChoice}
        overlaySettings={overlaySettings}
        setOverlaySettings={setOverlaySettings}
        notePreview={notePreview}
        textPreview={textPreview}
        onClose={onCloseClipDialog}
        onExport={onExportClips}
        exportScope={exportScope}
        setExportScope={setExportScope}
        selectedCount={selectedIds.length}
        exportMode={exportMode}
        setExportMode={setExportMode}
        exportFileName={exportFileName}
        setExportFileName={setExportFileName}
        angleOption={angleOption}
        setAngleOption={setAngleOption}
        selectedAngleIndex={selectedAngleIndex}
        setSelectedAngleIndex={setSelectedAngleIndex}
        videoSources={videoSources}
        primarySource={primarySource}
        secondarySource={secondarySource}
        setPrimarySource={setPrimarySource}
        setSecondarySource={setSecondarySource}
      />
    </>
  );
};
