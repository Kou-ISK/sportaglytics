import type { ChromaKey } from '../tactics/chromaKey';
export type ClipExportScope = 'all' | 'selected';
export type ClipExportMode = 'single' | 'perInstance' | 'perRow' | 'organizerRows';
export type ClipExportAngleOption =
  | 'allAngles'
  | 'single'
  | 'multi'
  | 'defaultAngles';
export type ClipExportAngleType = 'angle1' | 'angle2';

export interface ClipExportLabel {
  group: string;
  name: string;
}

export interface ClipExportOverlaySettings {
  enabled: boolean;
  showActionName: boolean;
  showActionIndex: boolean;
  showLabels: boolean;
  showMemo: boolean;
}

export const DEFAULT_CLIP_EXPORT_OVERLAY_SETTINGS: ClipExportOverlaySettings = {
  enabled: true,
  showActionName: true,
  showActionIndex: true,
  showLabels: true,
  showMemo: true,
};

export interface ClipExportFreezeFrame {
  time: number;
  duration: number;
  annotationPngPrimary?: string | null;
  annotationPngSecondary?: string | null;
}

export interface ClipExportMotionOverlay {
  start: number;
  end: number;
  baseWidth: number;
  baseHeight: number;
  target: 'primary' | 'secondary';
  png: string;
  keyframes: Array<{ time: number; x: number; y: number }>;
}

export interface ClipExportItem {
  sequenceViews?: { count: number; fingerprint: string };
  slideFrame?: string;
  /** Audio index in the selected angle source; omitted retains the first-track encoder default. */
  audioTrackIndex?: number;
  organizerRow?: { id: string; name: string };
  chromaKey?: Partial<Record<'primary' | 'secondary', ChromaKey>>;
  motionOverlays?: ClipExportMotionOverlay[];
  freezeFrames?: ClipExportFreezeFrame[];
  id: string;
  actionName: string;
  /** Optional rendered title; never overrides grouping or output filenames. */
  overlayActionName?: string;
  startTime: number;
  endTime: number;
  freezeAt?: number | null;
  freezeDuration?: number;
  labels?: ClipExportLabel[];
  memo?: string;
  actionIndex?: number;
  annotationPngPrimary?: string | null;
  annotationPngSecondary?: string | null;
  videoSource?: string;
  videoSource2?: string;
  angleType?: ClipExportAngleType;
}

export interface ClipExportPayload {
  progressId?: string;
  sourcePath: string;
  sourcePath2?: string;
  mode?: 'single' | 'dual';
  exportMode?: ClipExportMode;
  angleOption?:
    | 'all'
    | ClipExportAngleType
    | Exclude<ClipExportAngleOption, 'defaultAngles'>;
  outputDir?: string;
  outputFileName?: string;
  clips: ClipExportItem[];
  overlay: ClipExportOverlaySettings;
}

export interface ClipExportExecutionResult {
  success: boolean;
  canceled?: boolean;
  retainedDirectories?: import('../../types/ipc/exportProgressWindow').RetainedExportDirectory[];
  retainedLocationUnknown?: boolean;
  publishedOutputs?: string[];
  cleanupWarning?: string;
  error?: string;
}

export interface ClipExportSourceSelection {
  sourcePath?: string;
  sourcePath2?: string;
}

export interface ClipExportProgressState {
  current: number;
  total: number;
  message: string;
}

export type ClipExportExecutor = (
  payload: ClipExportPayload,
) => Promise<ClipExportExecutionResult>;

export interface ClipExportTextInspection {
  title: string;
  width: number;
  height: number;
  layout: import('./clipExportTextLayout').ClipExportTextLayout;
}
export interface ClipExportTextPreviewRequest {
  exports: ClipExportPayload[];
  previewIndex: number;
}
export interface ClipExportTextPreviewResult {
  clips: ClipExportTextInspection[];
  image?: string;
  error?: string;
}
