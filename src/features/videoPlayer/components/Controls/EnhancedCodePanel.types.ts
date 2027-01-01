import type { LabelNavigation, LabelStep } from '../../../../types/ipc/labelNavigation';
import type { SCLabel } from '../../../../types/timeline/sportscode';

export interface EnhancedCodePanelProps {
  /** Common package time, never a source file's currentTime; null when unavailable. */
  codingTime: number | null;
  /** A scrub or reverse gesture breaks continuous playback for queued PUSH commands. */
  codingDiscontinuity?: boolean;
  /** A pointer drag has not committed its playhead yet. */
  codingSeekPending?: boolean;
  captureSource?: import("../../../../types/liveCapture").CaptureSnapshot;
  /** Final media boundary. A growing capture has no fixed end yet. */
  codingDuration?: number;
  documentEditable?: boolean;
  timelineRows?: readonly import('../../../../types/timeline/core').TimelineRow[];
  timeline?: readonly import('../../../../types/timeline/core').TimelineData[];
  onMovie?: (items: import('../../../../types/timeline/core').TimelineData[]) => boolean;
  documentRevision?: number;
  prepareCapturePair?:(packagePath:string)=>boolean;
  recordingTargets?: import('../../app/hooks/useRecordingTargets').RecordingTargets;
  populateCodeRows?: (names:string[])=>void;
  bindRecordingNote?: (id: string, row: string) => (text: string) => boolean;
  addTimelineData: (
    actionName: string,
    startTime: number,
    endTime: number,
    memo: string,
    actionType?: string,
    actionResult?: string,
    labels?: Array<{ name: string; group: string }>,
    color?: string,
    mergeOverlaps?: boolean,
  ) => void | string;
  teamNames: string[];
  firstTeamName?: string;
  selectedIds?: string[];
  selectedTimelineLabels?: SCLabel[];
  onApplyLabels?: (
    ids: string[],
    labels: { name: string; group: string }[],
    operation?: 'remove',
  ) => boolean | void;
  windowHotkeys?: Array<{ id: string; label: string; key: string }>;
  onHotkeyKeyDown?: (hotkeyId: string) => void;
  onHotkeyKeyUp?: (hotkeyId: string) => void;
  labelNavigation?: LabelNavigation;
  onLabelStep?: (command: LabelStep) => void;
  onRecordingLayoutChange?: (state: {labelSession?: string; scope?: string; labelMode:boolean; buttons: import('../../../../types/settings/coreTypes').CodeWindowButton[]}) => void;
  onActiveLayoutChange?: (
    layout:
      | import('../../../../types/settings/coreTypes').CodeWindowLayout
      | null,
  ) => void;
}

export interface EnhancedCodePanelHandle {
  isRecording?: boolean;
  hasUnsavedWriters?: boolean;
  triggerAction: (
    teamName: string,
    actionName: string,
    buttonId?: string,
  ) => void;
}
