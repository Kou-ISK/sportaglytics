import { validNamedQueries, type NamedCount } from '../../shared/timeline/namedCounts';
import { validOpenReport, type OpenReport } from '../../shared/timeline/openReport';
import { isFlagList } from '../timeline/reviewFlags';
import { isLabelNavigation, isLabelRows, isLabelStep } from './labelNavigation';
import type { LabelNavigation, LabelRows, LabelStep } from './labelNavigation';
import { isFindDraft, type FindDraft } from './findDraft';
import { MAX_ANALYSIS_REVIEW_IDS } from './analysisWindow';
import type { VideoSeekMode } from '../video/seek';
import { isClipExportAudioSelections } from '../../shared/clipExport/clipExportAudio';
import type { ClipExportAudioSelection } from '../../shared/clipExport/clipExportAudio';
import { isTimelineProvenance } from '../timeline/provenance';
import { isAngleSyncCommand, isAngleSyncSnapshot } from './angleSync';
import type { AngleSyncCommand, AngleSyncSnapshot } from './angleSync';
import type { HotkeyConfig } from '../settings/coreTypes';
import type { CaptureTimelineState } from '../liveCapture';
import type {
  TimelineData,
  TimelineRow,
  TimelineRowSortSpec,
} from '../timeline/core';

export const TIMELINE_WINDOW_CHANNELS = {
  openWindow: 'timeline-window:open',
  openFind: 'timeline-window:open-find',
  findAction: 'timeline-window:find-action',
  closeWindow: 'timeline-window:close',
  isWindowOpen: 'timeline-window:is-open',
  syncToWindow: 'timeline-window:sync-to-window',
  sync: 'timeline-window:sync',
  clockToWindow: 'timeline-window:clock-to-window',
  clock: 'timeline-window:clock',
  command: 'timeline-window:command',
  visibility: 'timeline-window:visibility',
} as const;

/** One mounted owner and its synchronous document-open/reload generation. */
export interface TimelineDocumentIdentity {
  instanceId: string;
  generation: number;
}
export const parseTimelineDocumentId = (
  value: unknown,
): TimelineDocumentIdentity | null => {
  if (typeof value !== 'string') return null;
  const match =
    /^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}):(0|[1-9]\d*)$/.exec(
      value,
    );
  if (!match) return null;
  const generation = Number(match[2]);
  return Number.isSafeInteger(generation)
    ? { instanceId: match[1], generation }
    : null;
};

export interface TimelineWindowSyncPayload {
  labelNavigation?: LabelNavigation;
  findDraft?: FindDraft;
  frontTimelineName?: string;
  reportOnly?: boolean;
  openReport?: OpenReport;
  reportView?: number;
  reportCanLocate?: boolean;
  reportSources?: { names: string[]; switchable: boolean };
  documentId: string;
  /** Assigned at committed-state emission by the owner, never from wall time. */
  syncVersion: number;
  /** The operation whose selection and receipt were committed atomically. */
  selectionRequestId: string | null;
  audioSelections?: readonly ClipExportAudioSelection[];
  persistence?: { kind: 'load-error' | 'save-error'; message: string };
  liveCapture?: CaptureTimelineState;
  angleSync?: AngleSyncSnapshot;
  timeline: TimelineData[];
  rows: TimelineRow[];
  maxSec: number;
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  selectedIds: string[];
  teamNames: string[];
  videoSources: string[];
  hotkeys: HotkeyConfig[];
  updatedAt: number;
}

export interface TimelineWindowClockPayload {
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  updatedAt: number;
}

export type TimelineWindowCommand =
  | LabelStep
  | {
      type: 'report-evidence';
      reportView?: number;
      documentId: string;
      source: string;
      action: 'locate';
      ids: [string];
      syncVersion: number;
    }
  | {
      type: 'report-evidence';
      reportView?: number;
      documentId: string;
      source: string;
      action: 'select' | 'play' | 'playlist';
      ids: string[];
    }
  | {
      type: 'report-subscribe';
      active: boolean;
      reportView?: number;
      target?: string;
    }
  | {
      type: 'report-count-queries';
      reportView?: number;
      documentId: string;
      queries: NamedCount[];
    }
  | {
      type: 'report-switch-source';
      reportView?: number;
      documentId: string;
      name: string;
    }
  | { type: 'go-live' }
  | { type: 'show-capture-controls' }
  | { type: 'clip-export-ready'; ready: boolean }
  | { type: 'angle-sync'; command: AngleSyncCommand }
  | { type: 'open-matrix'; documentId: string }
  | { type: 'request-sync' }
  | { type: 'retry-persistence' }
  | { type: 'seek'; time: number; seekMode?: VideoSeekMode }
  | { type: 'seek-relative'; seconds: number }
  | {
      type: 'selection-change';
      labelRows?: LabelRows;
      documentId: string;
      requestId: string;
      ids: string[];
    }
  | { type: 'strip-contents'; documentId: string; ids: string[] }
  | { type: 'delete-items'; documentId: string; ids: string[] }
  | { type: 'split-item'; id: string; time: number }
  | { type: 'merge-items'; ids: string[] }
  | { type: 'update-memo'; id: string; memo: string }
  | { type: 'update-range'; id: string; startTime: number; endTime: number }
  | {
      type: 'update-item';
      id: string;
      updates: Partial<Omit<TimelineData, 'id'>>;
    }
  | {
      type: 'bulk-update-items';
      ids: string[];
      updates: Partial<Omit<TimelineData, 'id'>>;
    }
  | { type: 'duplicate-item'; id: string }
  | {
      type: 'create-item';
      actionName: string;
      startTime: number;
      endTime: number;
      color: string;
    }
  | { type: 'add-row'; name?: string; color?: string }
  | {
      type: 'update-row';
      id: string;
      updates: Pick<TimelineRow, 'name' | 'color'>;
    }
  | { type: 'move-row'; sourceId: string; targetId: string }
  | { type: 'sort-rows'; spec: TimelineRowSortSpec }
  | { type: 'delete-rows'; ids: string[] }
  | { type: 'paste-items'; items: TimelineData[]; targetRowId: string }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'review-instances'; documentId: string; ids: string[] }
  | { type: 'add-to-playlist'; ids: string[]; documentId?: string }
  | { type: 'hotkey-key-down'; hotkeyId: string }
  | { type: 'hotkey-key-up'; hotkeyId: string };

export interface TimelineWindowOpenOptions {
  activate: boolean;
}
export const isTimelineWindowOpenOptions = (
  value: unknown,
): value is TimelineWindowOpenOptions =>
  isObject(value) &&
  Object.keys(value).length === 1 &&
  typeof value.activate === 'boolean';

export interface TimelineFindAction {
  type: 'select' | 'reveal' | 'edit';
  id: string;
  documentId: string;
}

export const isTimelineFindAction = (
  value: unknown,
): value is TimelineFindAction =>
  isObject(value) &&
  ['select', 'reveal', 'edit'].some((type) => type === value.type) &&
  typeof value.id === 'string' &&
  value.id.length > 0 &&
  value.id.length <= 4096 &&
  parseTimelineDocumentId(value.documentId) !== null;

export type TimelineFindMessage =
  | TimelineFindAction
  | { type: 'draft'; documentId: string; draft: FindDraft };

export const isTimelineFindMessage = (
  value: unknown,
): value is TimelineFindMessage =>
  isTimelineFindAction(value) ||
  (isObject(value) &&
    value.type === 'draft' &&
    parseTimelineDocumentId(value.documentId) !== null &&
    isFindDraft(value.draft));

export interface ITimelineWindowAPI {
  openFind?: () => Promise<void>;
  findAction?: (action: TimelineFindMessage) => void;
  onFindAction?: (callback: (action: TimelineFindAction) => void) => () => void;
  openWindow: (options?: TimelineWindowOpenOptions) => Promise<void>;
  closeWindow: () => Promise<void>;
  isWindowOpen: () => Promise<boolean>;
  syncToWindow: (payload: TimelineWindowSyncPayload) => void;
  syncClockToWindow: (payload: TimelineWindowClockPayload) => void;
  sendCommand: (command: TimelineWindowCommand) => void;
  onSync: (
    callback: (payload: TimelineWindowSyncPayload) => void,
  ) => () => void;
  onClock: (
    callback: (payload: TimelineWindowClockPayload) => void,
  ) => () => void;
  onCommand: (callback: (command: TimelineWindowCommand) => void) => () => void;
  onVisibilityChange: (callback: (isOpen: boolean) => void) => () => void;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isString);

const isTimelineLabel = (value: unknown): boolean =>
  isObject(value) &&
  isString(value.name) &&
  (value.group === undefined || isString(value.group));

const isTimelineUpdates = (
  value: unknown,
): value is Partial<Omit<TimelineData, 'id'>> => {
  if (!isObject(value)) return false;
  const allowedKeys = new Set([
    'actionName',
    'startTime',
    'endTime',
    'memo',
    'labels',
    'color',
  ]);
  if (Object.keys(value).some((key) => !allowedKeys.has(key))) return false;
  return (
    (value.actionName === undefined || isString(value.actionName)) &&
    (value.startTime === undefined || isNumber(value.startTime)) &&
    (value.endTime === undefined || isNumber(value.endTime)) &&
    (value.memo === undefined || isString(value.memo)) &&
    (value.labels === undefined ||
      (Array.isArray(value.labels) && value.labels.every(isTimelineLabel))) &&
    (value.color === undefined || isString(value.color))
  );
};

const isTimelineItem = (value: unknown): value is TimelineData =>
  isObject(value) &&
  isString(value.id) &&
  isString(value.actionName) &&
  isNumber(value.startTime) &&
  isNumber(value.endTime) &&
  isString(value.memo) &&
  (value.reviewFlags === undefined || isFlagList(value.reviewFlags)) &&
  (value.labels === undefined ||
    (Array.isArray(value.labels) && value.labels.every(isTimelineLabel))) &&
  (value.color === undefined || isString(value.color)) &&
  (value.provenance === undefined || isTimelineProvenance(value.provenance));

const isTimelineRow = (value: unknown): value is TimelineRow =>
  isObject(value) &&
  isString(value.id) &&
  isString(value.name) &&
  isString(value.color);

const isHotkey = (value: unknown): value is HotkeyConfig =>
  isObject(value) &&
  isString(value.id) &&
  isString(value.label) &&
  isString(value.key) &&
  (value.recordingConflictOnly === undefined || typeof value.recordingConflictOnly === 'boolean') &&
  (value.recordingKeyId === undefined || typeof value.recordingKeyId === 'string') &&
    (value.disabled === undefined || typeof value.disabled === 'boolean');

const isTimelineRowSortSpec = (
  value: unknown,
): value is TimelineRowSortSpec => {
  if (!isObject(value)) return false;
  if (
    value.criterion !== 'color' &&
    value.criterion !== 'name' &&
    value.criterion !== 'instanceCount'
  ) {
    return false;
  }
  if (value.criterion === 'color') {
    return value.direction === undefined;
  }
  return value.direction === 'asc' || value.direction === 'desc';
};

export const isTimelineWindowSyncPayload = (
  value: unknown,
): value is TimelineWindowSyncPayload =>
  isObject(value) &&
  (value.labelNavigation === undefined ||
    isLabelNavigation(value.labelNavigation)) &&
  parseTimelineDocumentId(value.documentId) !== null &&
  Number.isSafeInteger(value.syncVersion) &&
  Number(value.syncVersion) > 0 &&
  (value.selectionRequestId === null ||
    (isString(value.selectionRequestId) &&
      parseTimelineDocumentId(`${value.selectionRequestId}:0`) !== null)) &&
  (value.persistence === undefined ||
    (isObject(value.persistence) &&
      (value.persistence.kind === 'load-error' ||
        value.persistence.kind === 'save-error') &&
      isString(value.persistence.message))) &&
  (value.reportCanLocate === undefined ||
    typeof value.reportCanLocate === 'boolean') &&
  (value.reportView === undefined ||
    (value.reportOnly === true &&
      Number.isSafeInteger(value.reportView) &&
      Number(value.reportView) > 0)) &&
  (value.reportOnly === undefined || typeof value.reportOnly === 'boolean') &&
  (value.openReport === undefined || (value.reportOnly === true && validOpenReport(value.openReport))) &&
  (value.reportSources === undefined ||
    (isObject(value.reportSources) &&
      isStringArray(value.reportSources.names) &&
      typeof value.reportSources.switchable === 'boolean')) &&
  (value.findDraft === undefined || isFindDraft(value.findDraft)) &&
  (value.frontTimelineName === undefined ||
    isString(value.frontTimelineName)) &&
  (value.angleSync === undefined || isAngleSyncSnapshot(value.angleSync)) &&
  (value.liveCapture === undefined ||
    (isObject(value.liveCapture) &&
      isNumber(value.liveCapture.availableEndSeconds) &&
      value.liveCapture.availableEndSeconds >= 0 &&
      typeof value.liveCapture.following === 'boolean' &&
      typeof value.liveCapture.interrupted === 'boolean')) &&
  Array.isArray(value.timeline) &&
  value.timeline.every(isTimelineItem) &&
  Array.isArray(value.rows) &&
  value.rows.every(isTimelineRow) &&
  isNumber(value.maxSec) &&
  isNumber(value.currentTime) &&
  typeof value.isPlaying === 'boolean' &&
  isNumber(value.playbackRate) &&
  isStringArray(value.selectedIds) &&
  isStringArray(value.teamNames) &&
  isStringArray(value.videoSources) &&
  (value.audioSelections === undefined ||
    isClipExportAudioSelections(value.audioSelections, value.videoSources)) &&
  Array.isArray(value.hotkeys) &&
  value.hotkeys.every(isHotkey) &&
  isNumber(value.updatedAt);

export const isTimelineWindowClockPayload = (
  value: unknown,
): value is TimelineWindowClockPayload =>
  isObject(value) &&
  isNumber(value.currentTime) &&
  typeof value.isPlaying === 'boolean' &&
  isNumber(value.playbackRate) &&
  isNumber(value.updatedAt);

export const isTimelineWindowCommand = (
  value: unknown,
): value is TimelineWindowCommand => {
  if (!isObject(value) || !isString(value.type)) return false;
  if (
    value.reportView !== undefined &&
    (!Number.isSafeInteger(value.reportView) || Number(value.reportView) <= 0)
  )
    return false;
  switch (value.type) {
    case 'report-evidence':
      return (
        parseTimelineDocumentId(value.documentId) !== null &&
        isString(value.source) &&
        ((value.action === 'locate' && isStringArray(value.ids) &&
          value.ids.length === 1 && !!value.ids[0] &&
          Number.isSafeInteger(value.syncVersion) && Number(value.syncVersion)>0) ||
          value.action === 'select' ||
          value.action === 'play' ||
          value.action === 'playlist') &&
        isStringArray(value.ids) &&
        (value.action !== 'play' || value.ids.length <= MAX_ANALYSIS_REVIEW_IDS)
      );
    case 'report-subscribe':
      return (
        typeof value.active === 'boolean' &&
        (value.target === undefined || isString(value.target))
      );
    case 'report-count-queries':
      return parseTimelineDocumentId(value.documentId) !== null && validNamedQueries(value.queries);
    case 'report-switch-source':
      return (
        parseTimelineDocumentId(value.documentId) !== null &&
        isString(value.name)
      );
    case 'clip-export-ready':
      return typeof value.ready === 'boolean';
    case 'angle-sync':
      return isAngleSyncCommand(value.command);
    case 'retry-persistence':
    case 'request-sync':
    case 'show-capture-controls':
    case 'go-live':
    case 'undo':
    case 'redo':
      return true;
    case 'seek':
      return (
        isNumber(value.time) &&
        (value.seekMode === undefined ||
          value.seekMode === 'exact' ||
          value.seekMode === 'preview' ||
          value.seekMode === 'scrub')
      );
    case 'seek-relative':
      return isNumber(value.seconds);
    case 'open-matrix':
      return parseTimelineDocumentId(value.documentId) !== null;
    case 'label-step':
      return isLabelStep(value);
    case 'selection-change':
      return (
        parseTimelineDocumentId(value.documentId) !== null &&
        isString(value.requestId) &&
        parseTimelineDocumentId(`${value.requestId}:0`) !== null &&
        isStringArray(value.ids) &&
        (value.labelRows === undefined || (!value.ids.length && isLabelRows(value.labelRows)))
      );
    case 'strip-contents':
    case 'delete-items':
      return (
        parseTimelineDocumentId(value.documentId) !== null &&
        isStringArray(value.ids)
      );
    case 'review-instances':
      return (
        parseTimelineDocumentId(value.documentId) !== null &&
        isStringArray(value.ids) &&
        value.ids.length <= 20000
      );
    case 'delete-rows':
      return isStringArray(value.ids);
    case 'add-to-playlist':
      return (
        isStringArray(value.ids) &&
        (value.documentId === undefined ||
          parseTimelineDocumentId(value.documentId) !== null)
      );
    case 'split-item':
      return (
        isString(value.id) &&
        value.id.length > 0 &&
        isNumber(value.time) &&
        value.time >= 0
      );
    case 'merge-items':
      return (
        isStringArray(value.ids) &&
        new Set(value.ids).size >= 2 &&
        value.ids.every((id) => id.length > 0)
      );
    case 'update-memo':
      return isString(value.id) && isString(value.memo);
    case 'update-range':
      return (
        isString(value.id) &&
        isNumber(value.startTime) &&
        isNumber(value.endTime)
      );
    case 'update-item':
      return isString(value.id) && isTimelineUpdates(value.updates);
    case 'bulk-update-items':
      return isStringArray(value.ids) && isTimelineUpdates(value.updates);
    case 'duplicate-item':
      return isString(value.id);
    case 'create-item':
      return (
        isString(value.actionName) &&
        isNumber(value.startTime) &&
        isNumber(value.endTime) &&
        isString(value.color)
      );
    case 'add-row':
      return (
        (value.name === undefined || isString(value.name)) &&
        (value.color === undefined || isString(value.color))
      );
    case 'update-row':
      return (
        isString(value.id) &&
        isObject(value.updates) &&
        isString(value.updates.name) &&
        isString(value.updates.color)
      );
    case 'move-row':
      return isString(value.sourceId) && isString(value.targetId);
    case 'sort-rows':
      return isTimelineRowSortSpec(value.spec);
    case 'paste-items':
      return (
        Array.isArray(value.items) &&
        value.items.every(isTimelineItem) &&
        isString(value.targetRowId)
      );
    case 'hotkey-key-down':
    case 'hotkey-key-up':
      return isString(value.hotkeyId);
    default:
      return false;
  }
};
