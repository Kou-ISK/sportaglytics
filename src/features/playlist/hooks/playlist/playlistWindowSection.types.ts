import type { PlaylistExportContent } from '../../domain/playlistExportContent';
import type { ClipExportTextPreviewState } from '../../../../shared/clipExport/useClipExportTextPreview';
import type {
  DrawingObject,
  ItemAnnotation,
  PlaylistItem,
  PlaylistRow,
  PlaylistType,
} from '../../../../types/playlist/core';
import type { PlaylistWorkspaceMode } from '../../../../types/playlist/window';
import type {
  ClipExportAngleOption as AngleOption,
  ClipExportMode as ExportMode,
  ClipExportOverlaySettings as OverlaySettings,
  ClipExportScope,
} from '../../../../shared/clipExport/clipExportTypes';
import type { AnnotationCanvasRef } from '../../components/AnnotationCanvas';

export type PlaylistViewMode = 'dual' | 'angle1' | 'angle2';
export type PlaylistDndSensors = ReturnType<
  typeof import('@dnd-kit/core').useSensors
>;

export interface BuildHeaderSectionParams {
  playlistName: string;
  hasUnsavedChanges: boolean;
  exportInProgress: boolean;
  hasDualSources: boolean;
  anchorEl: HTMLElement | null;
  onMenuOpen: (event: React.MouseEvent<HTMLElement>) => void;
  onMenuClose: () => void;
  onSaveClick: () => void;
  onLoadClick: () => void;
  onViewModeChange: (mode: PlaylistViewMode) => void;
  workspaceMode: PlaylistWorkspaceMode;
  onWorkspaceModeChange: (mode: PlaylistWorkspaceMode) => void;
  inspectorVisible: boolean;
  onInspectorToggle: () => void;
  setSaveDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setExportDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export interface BuildVideoAreaSectionParams {
  slide?: PlaylistItem['slide'];
  currentVideoSource: string | null;
  currentVideoSource2: string | null;
  viewMode: PlaylistViewMode;
  isDrawingMode: boolean;
  drawingTarget: 'primary' | 'secondary';
  onDrawingTargetChange: (target: 'primary' | 'secondary') => void;
  annotationCanvasRefPrimary: React.RefObject<AnnotationCanvasRef | null>;
  annotationCanvasRefSecondary: React.RefObject<AnnotationCanvasRef | null>;
  primaryCanvasSize: { width: number; height: number };
  secondaryCanvasSize: { width: number; height: number };
  primaryContentRect: {
    width: number;
    height: number;
    offsetX: number;
    offsetY: number;
  };
  secondaryContentRect: {
    width: number;
    height: number;
    offsetX: number;
    offsetY: number;
  };
  currentAnnotation: ItemAnnotation | null;
  defaultFreezeDuration: number;
  onObjectsChange: (
    objects: DrawingObject[],
    target?: 'primary' | 'secondary',
  ) => void;
  onFreezeDurationChange: (freezeDuration: number) => void;
  currentTime: number;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  videoRef2: React.RefObject<HTMLVideoElement | null>;
  hasItems: boolean;
  controlsVisible: boolean;
  scrubOwnerKey?: string;
  sliderMin: number;
  sliderMax: number;
  marks: { value: number; label: string }[];
  isPlaying: boolean;
  isFrozen: boolean;
  autoAdvance: boolean;
  loopPlaylist: boolean;
  isMuted: boolean;
  volume: number;
  isFullscreen: boolean;
  onSeek: (event: Event, value: number | number[]) => void;
  onSeekCommitted: (time: number) => void;
  onPrevious: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onToggleAutoAdvance: () => void;
  onToggleLoop: () => void;
  onToggleDrawingMode: () => void;
  onToggleMute: () => void;
  onVolumeChange: (event: Event, value: number | number[]) => void;
  onToggleFullscreen: () => void;
  onVideoAreaHoverChange: (hovered: boolean) => void;
  onVideoAreaInteraction: () => void;
  height?: string | number;
}

export interface BuildItemSectionParams {
  items: PlaylistItem[];
  currentIndex: number;
  selectedItemIds: Set<string>;
  sensors: PlaylistDndSensors;
  onDragEnd: (event: import('@dnd-kit/core').DragEndEvent) => void;
  onRemove: (id: string) => void;
  onPlay: (id?: string) => void;
  onEditNote: (itemId: string) => void;
  onToggleSelect: (id: string) => void;
}

export interface BuildDialogsSectionParams {
  saveDialogOpen: boolean;
  onCloseSaveDialog: () => void;
  onSavePlaylistAs: (
    type: PlaylistType,
    name: string,
    shouldCloseAfterSave?: boolean,
  ) => void;
  playlistName: string;
  playlistType: PlaylistType;
  closeAfterSave: boolean;
  exportDialogOpen: boolean;
  onCloseExportDialog: () => void;
  onExportPlaylist: (sequence?: boolean) => void;
  exportFileName: string;
  setExportFileName: React.Dispatch<React.SetStateAction<string>>;
  exportScope: ClipExportScope;
  setExportScope: React.Dispatch<React.SetStateAction<ClipExportScope>>;
  selectedCount: number;
  content: PlaylistExportContent;
  setContent: React.Dispatch<React.SetStateAction<PlaylistExportContent>>;
  availableSlideCount: number;
  hasVideo: boolean;
  outputItemCount: number;
  hasParallelViews: boolean;
  visibleCamera?: 0 | 1;
  rowSummary?: { id: string; name: string; count: number; hasVideo?: boolean }[];
  exportMode: ExportMode;
  setExportMode: React.Dispatch<React.SetStateAction<ExportMode>>;
  angleOption: AngleOption;
  setAngleOption: React.Dispatch<React.SetStateAction<AngleOption>>;
  videoSources: string[];
  selectedAngleIndex: number;
  setSelectedAngleIndex: React.Dispatch<React.SetStateAction<number>>;
  overlayChoice: boolean | null;
  onOverlayChoice: (enabled: boolean) => void;
  notePreview: string;
  textPreview?: ClipExportTextPreviewState;
  overlaySettings: OverlaySettings;
  setOverlaySettings: React.Dispatch<React.SetStateAction<OverlaySettings>>;
  exportInProgress: boolean;
  noteDialogOpen: boolean;
  onCloseNoteDialog: () => void;
  onSaveNote: (note: string) => void;
  initialNote: string;
  itemName: string;
  saveProgress: { current: number; total: number } | null;
}

export interface BuildNowPlayingSectionParams {
  currentItem: PlaylistItem | null;
  isFrozen: boolean;
  currentIndex: number;
  totalCount: number;
  currentAnnotation: ItemAnnotation | null;
}

export interface BuildOrganizerSectionParams {
  items: PlaylistItem[];
  rows: PlaylistRow[];
  currentIndex: number;
  selectedItemIds: Set<string>;
  onSelectItem: (
    id: string,
    modifiers: { additive: boolean; range: boolean },
  ) => void;
  onPlayItem: (id: string) => void;
}
