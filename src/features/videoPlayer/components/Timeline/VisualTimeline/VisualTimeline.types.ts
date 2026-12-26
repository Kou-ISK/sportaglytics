import type { LabelNavigation, LabelRows, LabelStep } from '../../../../../types/ipc/labelNavigation';
import type { VideoSeekMode } from '../../../../../types/video/seek';
import type { ClipExportAudioSelection } from '../../../../../shared/clipExport/clipExportAudio';
import type { AngleSyncSnapshot } from '../../../../../types/ipc/angleSync';
import type {
  TimelineData,
  TimelineRow,
} from '../../../../../types/timeline/core';

export interface VisualTimelineProps {
  documentId?: string;
  angleSync?: AngleSyncSnapshot;
  timeline: TimelineData[];
  rows: TimelineRow[];
  maxSec: number;
  currentTime: number;
  onSeek: (time: number, mode?: VideoSeekMode) => void;
  onSeekRelative?: (seconds: number) => void;
  onDelete: (ids: string[]) => void;
  selectedIds: string[];
  labelNavigation?: LabelNavigation;
  onLabelRowTab?: (direction: 1 | -1) => boolean;
  onLabelStep?: (step: LabelStep) => void;
  onSelectionChange: (ids: string[], labelRows?: LabelRows) => void;
  onUpdateMemo?: (id: string, memo: string) => void;
  onUpdateTimeRange?: (id: string, startTime: number, endTime: number) => void;
  onUpdateTimelineItem?: (
    id: string,
    updates: Partial<Omit<TimelineData, 'id'>>,
  ) => void;
  onStripContents?: (ids: string[]) => void;
  bulkUpdateTimelineItems?: (
    ids: string[],
    updates: Partial<Omit<TimelineData, 'id'>>,
  ) => void;
  onSplitTimelineItem?: (id: string, time: number) => void;
  onMergeTimelineItems?: (ids: string[]) => void;
  onDuplicateTimelineItem?: (id: string) => string | null;
  onCreateTimelineItem?: (
    actionName: string,
    startTime: number,
    endTime: number,
    color: string,
  ) => void;
  onAddRow?: (name?: string, color?: string) => void;
  onUpdateRow?: (
    id: string,
    updates: Pick<TimelineRow, 'name' | 'color'>,
  ) => void;
  onMoveRow?: (sourceId: string, targetId: string) => void;
  onDeleteRows?: (ids: string[]) => void;
  onPasteTimelineItemsToRow?: (
    items: TimelineData[],
    targetRowId: string,
  ) => string[];
  teamNames: string[];
  videoSources?: string[];
  audioSelections?: readonly ClipExportAudioSelection[];
  onUndo?: () => void;
  onRedo?: () => void;
  onReviewInstances?: (items: TimelineData[]) => void;
  onAddToPlaylist?: (items: TimelineData[]) => void;
}
