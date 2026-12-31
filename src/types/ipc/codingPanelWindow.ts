import {validWorkingBehavior} from '../settings/workingBehavior';
import { validWorkingLinks } from '../settings/workingLinks';
import { validCanvasBase } from '../settings/workingCanvas';
import { validWorkingAppearance } from '../settings/workingAppearance';
import { validWorkingShortcut } from '../settings/workingShortcut';
import { isReportChartView } from '../settings/reportChartView';
import { validReferences, type WindowReferences } from '../../shared/codeWindowScript/windowValues';
import { compatibleLabelPair } from '../settings/linkedLabelPair';
import { isLabelNavigation, isLabelStep } from './labelNavigation';
import type { LabelNavigation, LabelStep } from './labelNavigation';
import { isCodeWindowReport } from '../settings/codeWindowReport';
import { validCopiedShortcut } from '../settings/nativeShortcut';
import { isNativeBitmapBudget } from '../settings/nativeBitmap';
import type { NativeButtonBitmap } from '../settings/nativeBitmap';
import { isNativeButtonOrigin, isNativeDraft } from '../settings/nativeDraft';
import type {
  ActionDefinition,
  CodeWindowLayout,
  HotkeyConfig,
} from '../settings/coreTypes';
import type { SCLabel } from '../timeline/sportscode';

export const CODING_PANEL_WINDOW_CHANNELS = {
  openWindow: 'coding-panel:open-window',
  closeWindow: 'coding-panel:close-window',
  isWindowOpen: 'coding-panel:is-window-open',
  syncToWindow: 'coding-panel:sync-to-window',
  sync: 'coding-panel:sync',
  command: 'coding-panel:command',
} as const;

/** Runtime only. Sent from the document owner, never accepted as a command. */
export type ActiveCodeGuard = { buttonId: string; guard: string };

/** Transient, bound to one activation. Never serialized into a Code Window. */
export type PendingLiveNote = { id: string; text: string };
export type CodeNoteRequest = {id:string; name:string; when:'activation'|'deactivation'};
export const MAX_LIVE_NOTE_LENGTH = 4096;

/** Computed by the owner of the current timeline, never loaded from a document. */
export type PeriodReading = { buttonId: string; count: number } & (
  | { later: boolean; phaseCounts?: never }
  | { phaseCounts: [number, number]; later?: never }
);

export type ButtonCount = {
  buttonId: string;
  count: number;
  outputColor?: string;
  /** Display only. The evidence count is never a substitute for this output. */
  durationOutput?: string;
  /** Owner-generated scalar display, never a recording or evidence count. */
  metricOutput?: string;
  /** Values only. Series metadata comes from the receiving document. */
  chartValues?: number[];
  /** Unrounded percentage for an owner-bound read-only display. */
  possessionReading?: number;
  /** Denominator for a display-only label percentage. Count is occurrences. */
  labelRateBase?: number;
};

export interface LabelSourceChoice {
  name: string;
  selected?: string;
  options: { id: string; title: string }[];
}

export interface LinkedLabelDocument {
  choices?: LabelSourceChoice[];
  reference?: WindowReferences;
  batch?: string;
  token: string;
  layout: CodeWindowLayout;
}

// The limit belongs to this app's per-package set of recording surfaces.
export interface StatisticalOperation {
  id: string;
  window?: string;
  name: string;
  down: boolean;
  ticket?: string;
  destination?: string;
  choices?: { badge: string; ticket?: string }[];
}

export const MAX_EXTRA_WRITERS = 3;
export interface WriterSummary {
  view: string;
  title: string;
  target?: string;
  pending: boolean;
  hidden: boolean;
}
export interface CodingPanelWindowSyncPayload {
  /** Additional controller in the same package. Its view changes on each reopen. */
  writerView?: string;
  referenceBadge?: string;
  timelineRevision?: number;
  destinations?: {lease:string;active:string;names:string[]};
  recordingTarget?: {name:string;canUndo:boolean;canRedo:boolean};

  writers?: WriterSummary[];
  linkedLabels?: LinkedLabelDocument;
  linkedView?: true;
  periodLabels?: PeriodReading[];
  instanceCounts?: ButtonCount[];
  labelNavigation?: LabelNavigation;
  captureClock?: { sessionId: string; enabled: boolean; ready: boolean };
  documentEditable?: boolean;
  /** Ephemeral identity of pending Codes owned by this canvas. */
  activeCodeBatch?: string;
  /** Local linked transitions include idle → recording and changes of clock. */
  linkedInputBatch?: string;
  /** A position change on the playback clock, never an authorization token. */
  linkedSeekSequence?: number;
  codeNoteRequest?: CodeNoteRequest;
  activeMode: 'code' | 'label';
  customLayout: CodeWindowLayout | null;
  teamNames: string[];
  firstTeamName?: string;
  activeActions: ActionDefinition[];
  activeRecordings: Record<string, { startTime: number; liveNote?: PendingLiveNote }>;
  inferredNativeLinks?:boolean;
  verifiedStandalone?:true;
  observerReady?:true;
  statisticalPush?: StatisticalOperation[];
  activeCanvasButtonIds?: string[];
  activeCodeGuards?: ActiveCodeGuard[];
  primaryAction: string | null;
  activeLabelButtons: Record<string, boolean>;
  isRecording: boolean;
  labelSelections: Record<string, Record<string, string>>;
  selectedTimelineLabels: SCLabel[];
  statusMessage: string | null;
  hotkeys: HotkeyConfig[];
  codeWindowFilePath?: string;
  codeWindowDocumentId?: string;
  codeWindowResumeMode?: 'code' | 'label' | 'edit' | 'report';
}

export type FinishActiveCodes = {
  type: 'finish-active-codes';
  action: 'close' | 'cancel';
  documentId: string;
  batch: string;
};

export type WriterInput = Extract<PanelCommand,{type:
  'document-mode' | 'layout-updated' | 'save-layout' | 'custom-button-click' | 'answer-code-note' | 'set-live-note' | 'finish-active-codes' | 'request-sync' | 'capture-clock' | 'writer-history' | 'open-linked-labels' | 'select-label-source'
}>;

export type CodingPanelWindowCommand =
  | PanelCommand
  | {type:'prepare-capture-pair';documentId:string;sessionId:string}
  | { type: 'open-writer'; documentId: string; resume?: string; target?: {name:string;lease:string} }
  | { type: 'writer-reader'; view:string; input: Extract<PanelCommand,{type:'linked-label'|'close-linked-labels'|'request-sync'}> }
  | { type: 'writer-closed'; view: string }
  | { type: 'writer-foreground'; view: string; active: boolean }
  | { type: 'writer-input'; view: string; input: WriterInput };

type PanelCommand =
  | { type:'statistical-push'; documentId:string; ticket:string }
  | {type:'writer-history';documentId:string;direction:'undo'|'redo'}
  | LabelStep
  | { type: 'select-label-source'; documentId: string; token: string; name: string; id: string }
  | { type: 'open-linked-labels'; documentId: string }
  | { type: 'close-linked-labels'; token: string }
  | { type: 'linked-label'; token: string; batch: string; buttonId: string }
  | { type: 'end-label-navigation' }
  | FinishActiveCodes
  | { type:'answer-code-note'; documentId:string; note:PendingLiveNote }
  | { type: 'set-live-note'; documentId: string; batch: string; note: PendingLiveNote }
  | { type: 'capture-clock'; sessionId: string; documentId: string; enabled: boolean }
  | { type: 'request-sync' }
  | { type: 'open-label-report' }
  | { type: 'document-mode'; documentId: string; mode: 'code' | 'label' | 'edit' | 'report' }
  | { type: 'set-mode'; mode: 'code' | 'label' }
  | { type: 'layout-updated'; documentId?:string; layout: CodeWindowLayout }
  | {
      type: 'save-layout';
      documentId?: string;
      layout: CodeWindowLayout;
      saveAs: boolean;
      filePath?: string;
    }
  | { type: 'hotkey-key-down'; hotkeyId: string }
  | { type: 'hotkey-key-up'; hotkeyId: string }
  | { type: 'custom-button-click'; buttonId: string; documentId?: string; periodTitle?: string; periodGroup?: string; switchBatch?: string; linkedInputBatch?: string }
  | { type: 'remove-selected-label'; buttonId: string; documentId?: string; periodTitle?: string; periodGroup?: string; switchBatch?: string }
  | { type: 'action-click'; teamName: string; actionName: string }
  | {
      type: 'label-select';
      actionName: string;
      groupName: string;
      option: string;
    };

export interface ICodingPanelWindowAPI {
  openWindow: () => Promise<void>;
  closeWindow: () => Promise<void>;
  isWindowOpen: () => Promise<boolean>;
  syncToWindow: (payload: CodingPanelWindowSyncPayload) => void;
  sendCommand: (command: CodingPanelWindowCommand) => void;
  onSync: (callback: (payload: CodingPanelWindowSyncPayload) => void) => void;
  offSync: (callback: (payload: CodingPanelWindowSyncPayload) => void) => void;
  onCommand: (callback: (command: CodingPanelWindowCommand) => void) => void;
  offCommand: (callback: (command: CodingPanelWindowCommand) => void) => void;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === 'string';

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isString);

const isActionDefinition = (value: unknown): value is ActionDefinition => {
  if (!isPlainObject(value)) return false;
  return (
    isString(value.action) &&
    isStringArray(value.results) &&
    isStringArray(value.types) &&
    (value.groups === undefined ||
      (Array.isArray(value.groups) &&
        value.groups.every(
          (group) =>
            isPlainObject(group) &&
            isString(group.groupName) &&
            isStringArray(group.options),
        )))
  );
};

const isHotkeyConfig = (value: unknown): value is HotkeyConfig => {
  if (!isPlainObject(value)) return false;
  return (
    isString(value.id) &&
    isString(value.label) &&
    isString(value.key) &&
    (value.recordingConflictOnly === undefined || typeof value.recordingConflictOnly === 'boolean') &&
    (value.recordingKeyId === undefined || typeof value.recordingKeyId === 'string') &&
    (value.disabled === undefined || typeof value.disabled === 'boolean')
  );
};

export const isButtonLink = (value: unknown): boolean => {
  if (!isPlainObject(value)) return false;
  return (
    isString(value.id) &&
    isString(value.fromButtonId) &&
    isString(value.toButtonId) &&
    (value.type === 'exclusive' ||
      value.type === 'deactivate' ||
      value.type === 'activate' ||
      value.type === 'start' ||
      value.type === 'label-before' || value.type === 'label-after' ||
      value.type === 'sequence')
  );
};

export function validNoteSetting(value: Record<string,unknown>) {
  return value.notePrompt === undefined || (value.type === 'action' && value.nativeOrigin === undefined &&
    (value.notePrompt === 'activation' || value.notePrompt === 'deactivation'));
}

const isCodeWindowButton = (value: unknown): boolean => {
  if (!isPlainObject(value)) return false;
  return (
    isString(value.id) &&
    validNoteSetting(value) &&
    validWorkingAppearance(value) &&
    validWorkingBehavior(value) && validWorkingShortcut(value) &&
    ((value.type === 'native' && isNativeButtonOrigin(value.nativeOrigin)) ||
      ((value.type === 'action' || value.type === 'label' ||
        ((value.type === 'toggle' || value.type === 'inactive' || value.type === 'movie') && value.copiedRecordingKey === undefined && value.copiedShortcutEvent === undefined)) &&
        value.nativeOrigin === undefined)) &&
    isString(value.name) &&
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.y) &&
    isFiniteNumber(value.width) &&
    isFiniteNumber(value.height) &&
    validCopiedShortcut(value) &&
    (value.scriptIdentifier === undefined ||
      isString(value.scriptIdentifier)) &&
    (value.reportChartView === undefined ||
      (isString(value.scriptSource) && isReportChartView(value.reportChartView))) &&
    (value.scriptSource === undefined || isString(value.scriptSource))
  );
};

function* validatedLayoutImages(
  buttons: unknown[],
): Iterable<NativeButtonBitmap> {
  for (const button of buttons) {
    if (!isPlainObject(button) || button.type !== 'native') continue;
    if (
      isNativeButtonOrigin(button.nativeOrigin) &&
      button.nativeOrigin.appearance?.image
    )
      yield button.nativeOrigin.appearance.image;
  }
}

const isCodeWindowLayout = (value: unknown): value is CodeWindowLayout => {
  if (!isPlainObject(value)) return false;
  return (
    (value.report === undefined || isCodeWindowReport(value.report)) &&
    isString(value.id) &&
    isString(value.name) &&
    isFiniteNumber(value.canvasWidth) &&
    isFiniteNumber(value.canvasHeight) && validCanvasBase(value) &&
    Array.isArray(value.buttons) &&
    value.buttons.every(isCodeWindowButton) &&
    isNativeBitmapBudget(validatedLayoutImages(value.buttons)) &&
    (value.nativeDraft === undefined || isNativeDraft(value.nativeDraft)) &&
    validWorkingLinks(value as unknown as CodeWindowLayout) &&
    (value.buttonLinks === undefined ||
      (Array.isArray(value.buttonLinks) &&
        value.buttonLinks.every(isButtonLink)))
  );
};

function isPendingLiveNote(value: unknown): value is PendingLiveNote {
  return isPlainObject(value) && isBatchId(value.id) &&
    isString(value.text) && value.text.length <= MAX_LIVE_NOTE_LENGTH &&
    !/[\r\n]/.test(value.text) && !value.text.includes(String.fromCharCode(0));
}

const isRecordingMap = (
  value: unknown,
): value is Record<string, { startTime: number; liveNote?: PendingLiveNote }> => {
  if (!isPlainObject(value)) return false;
  return Object.values(value).every(
    (entry) => isPlainObject(entry) && isFiniteNumber(entry.startTime) &&
      (entry.liveNote === undefined || isPendingLiveNote(entry.liveNote)),
  );
};

const isBooleanMap = (value: unknown): value is Record<string, boolean> => {
  if (!isPlainObject(value)) return false;
  return Object.values(value).every((entry) => typeof entry === 'boolean');
};

const isLabelSelections = (
  value: unknown,
): value is Record<string, Record<string, string>> => {
  if (!isPlainObject(value)) return false;
  return Object.values(value).every((entry) => {
    if (!isPlainObject(entry)) return false;
    return Object.values(entry).every(isString);
  });
};

const isTimelineLabel = (value: unknown): value is SCLabel => {
  if (!isPlainObject(value)) return false;
  return (
    isString(value.name) && (value.group === undefined || isString(value.group))
  );
};

const isBatchId = (value: unknown): boolean =>
  isString(value) && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);

function isSourceName(value: unknown): value is string {
  return isString(value) && !!value.trim() && value.length <= 4096;
}

function validStatOperation(v: unknown): boolean {
  if (!isPlainObject(v) || !isString(v.id) || !isSourceName(v.name) ||
      typeof v.down !== 'boolean' || (v.window !== undefined && !isSourceName(v.window)) ||
      (v.destination !== undefined && !isSourceName(v.destination))) return false;
  if (v.choices === undefined)
    return v.ticket === undefined || (isBatchId(v.ticket) && !!(v.window ?? v.destination));
  if (!v.window || v.ticket !== undefined || v.destination !== undefined ||
      !Array.isArray(v.choices) || v.choices.length < 2 || v.choices.length > MAX_EXTRA_WRITERS)
    return false;
  const badges = new Set<string>();
  return v.choices.every(option => {
    if (!isPlainObject(option) || !isString(option.badge) || !/^[0-9a-f]{8}$/i.test(option.badge) ||
        badges.has(option.badge.toLowerCase()) || (option.ticket !== undefined && !isBatchId(option.ticket))) return false;
    badges.add(option.badge.toLowerCase());
    return true;
  });
}

function validSourceChoices(value: unknown): boolean {
  if (!Array.isArray(value) || value.length > MAX_EXTRA_WRITERS + 1) return false;
  const names = new Set<string>();
  const ids = new Set<string>();
  return value.every((item: unknown) => {
    if (!isPlainObject(item) || !isSourceName(item.name) || names.has(item.name) ||
      !Array.isArray(item.options) || !item.options.length || item.options.length > MAX_EXTRA_WRITERS)
      return false;
    names.add(item.name);
    return item.options.every((o: unknown) => {
      if (!isPlainObject(o) || !isString(o.id) || !isBatchId(o.id) || ids.has(o.id) ||
        !isString(o.title) || !o.title.trim() || o.title.length > 255) return false;
      ids.add(o.id);
      return true;
    }) && (item.selected === undefined || item.options.some(o => o.id === item.selected));
  });
}

function isPeriodReadings(value: unknown): value is PeriodReading[] {
  if (!Array.isArray(value)) return false;
  const seen = new Set<string>();
  for (const item of value) {
    if (!isPlainObject(item) || !isString(item.buttonId) || seen.has(item.buttonId) ||
        (item.phaseCounts === undefined ? typeof item.later !== 'boolean' :
          item.later !== undefined || !Array.isArray(item.phaseCounts) || item.phaseCounts.length !== 2 ||
          ![item.phaseCounts[0], item.phaseCounts[1]].every(n => Number.isSafeInteger(n) && n >= 0)) ||
        typeof item.count !== 'number' ||
        !Number.isSafeInteger(item.count) || item.count < 0) return false;
    seen.add(item.buttonId);
  }
  return true;
}

export function isMetricOutput(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 &&
    /^(?:算出不可|分母なし|-?\d{1,16}(?:\.\d{1,6})?(?: ?%| 秒|件)?|\d{1,13}(?::[0-5]\d){1,2}(?:\.\d{1,6})?)$/.test(value);
}

function isButtonCounts(value: unknown): value is ButtonCount[] {
  if (!Array.isArray(value)) return false;
  const seen = new Set<string>();
  for (const item of value) {
    if (!isPlainObject(item) || !isString(item.buttonId) || !item.buttonId ||
        (item.outputColor !== undefined && (!isString(item.outputColor) || !/^#[0-9a-f]{6}$/.test(item.outputColor))) ||
        (item.chartValues !== undefined &&
          (!Array.isArray(item.chartValues) || !item.chartValues.length || item.chartValues.length > 32 ||
           Array.from(item.chartValues).some(n => !Number.isFinite(n) || n < 0 || n > Number.MAX_SAFE_INTEGER) ||
           item.count !== 0 || item.labelRateBase !== undefined || item.possessionReading !== undefined ||
           item.durationOutput !== undefined || item.outputColor !== undefined || item.metricOutput !== undefined)) ||
        (item.possessionReading !== undefined &&
          (typeof item.possessionReading !== 'number' || !Number.isFinite(item.possessionReading) ||
           item.possessionReading < 0 || item.possessionReading > 100 || item.count !== 0 ||
           item.labelRateBase !== undefined || item.durationOutput !== undefined ||
           item.outputColor !== undefined || item.metricOutput !== undefined)) ||
        (item.metricOutput !== undefined &&
          (!isMetricOutput(item.metricOutput) || item.count !== 0 ||
           item.labelRateBase !== undefined || item.durationOutput !== undefined ||
           item.outputColor !== undefined)) ||
        (item.labelRateBase !== undefined &&
          (item.outputColor !== undefined || item.durationOutput !== undefined ||
           typeof item.labelRateBase !== 'number' || !Number.isSafeInteger(item.labelRateBase) ||
           item.labelRateBase < 0 || (item.labelRateBase === 0 && item.count !== 0))) ||
        (item.durationOutput !== undefined &&
          (item.outputColor !== undefined || !isString(item.durationOutput) ||
           !/^(?:\d{1,13}:[0-5]\d:[0-5]\d|(?:100|[1-9]?\d)%|分母なし|算出不可)$/.test(item.durationOutput))) ||
        seen.has(item.buttonId) || typeof item.count !== 'number' ||
        !Number.isSafeInteger(item.count) || item.count < 0) return false;
    seen.add(item.buttonId);
  }
  return true;
}

export const isCodingPanelWindowSyncPayload = (
  value: unknown,
): value is CodingPanelWindowSyncPayload => {
  if (!isPlainObject(value)) return false;
  return (
    (value.timelineRevision === undefined || (typeof value.timelineRevision === "number" && Number.isSafeInteger(value.timelineRevision) && value.timelineRevision >= 0)) &&
    (value.referenceBadge === undefined || (isString(value.referenceBadge) && /^[a-f0-9]{8}$/i.test(value.referenceBadge))) &&
    (value.writerView === undefined || (isBatchId(value.writerView) &&
      value.writers === undefined && value.destinations === undefined && value.activeMode === 'code' &&
      (value.codeWindowResumeMode === 'code' || value.codeWindowResumeMode === 'edit' || value.codeWindowResumeMode === 'report') && isBatchId(value.codeWindowDocumentId) && isCodeWindowLayout(value.customLayout))) &&
    (value.destinations === undefined || (isPlainObject(value.destinations) && isString(value.destinations.lease) &&
      isString(value.destinations.active) && Array.isArray(value.destinations.names) && value.destinations.names.length<=256 &&
      value.destinations.names.every(isTargetName) && value.destinations.names.includes(value.destinations.active))) &&
    (value.recordingTarget===undefined || (value.writerView!==undefined && isPlainObject(value.recordingTarget) &&
      isTargetName(value.recordingTarget.name) && typeof value.recordingTarget.canUndo==='boolean' && typeof value.recordingTarget.canRedo==='boolean')) &&
    (value.writers === undefined || (Array.isArray(value.writers) &&
      value.writers.length > 0 && value.writers.length <= MAX_EXTRA_WRITERS &&
      value.writers.every((w: unknown) => isPlainObject(w) && isBatchId(w.view) &&
        isString(w.title) && (w.target === undefined || isTargetName(w.target)) &&
        typeof w.pending === 'boolean' && typeof w.hidden === 'boolean') &&
      new Set(value.writers.map(w => w.view)).size === value.writers.length)) &&
    (value.linkedView === undefined || (value.linkedView === true && value.linkedLabels !== undefined)) &&
    (value.linkedLabels === undefined || (isPlainObject(value.linkedLabels) &&
      (value.linkedLabels.choices === undefined || validSourceChoices(value.linkedLabels.choices)) &&
      (value.linkedLabels.reference === undefined || validReferences(value.linkedLabels.reference, MAX_EXTRA_WRITERS)) &&
      (value.linkedLabels.batch === undefined || (isBatchId(value.linkedLabels.batch) &&
        value.linkedLabels.reference !== undefined && isBatchId(value.activeCodeBatch))) &&
      isBatchId(value.linkedLabels.token) && isCodeWindowLayout(value.linkedLabels.layout) &&
      isCodeWindowLayout(value.customLayout) &&
      compatibleLabelPair(value.customLayout, value.linkedLabels.layout) && value.activeMode === 'code' && isString(value.codeWindowDocumentId))) &&
    (value.labelNavigation === undefined || isLabelNavigation(value.labelNavigation)) &&
    (value.periodLabels === undefined || isPeriodReadings(value.periodLabels)) &&
    (value.instanceCounts === undefined || isButtonCounts(value.instanceCounts)) &&
    (value.codeNoteRequest === undefined ||
      (isPlainObject(value.codeNoteRequest) && isBatchId(value.codeNoteRequest.id) &&
        isString(value.codeNoteRequest.name) &&
        (value.codeNoteRequest.when === 'activation' || value.codeNoteRequest.when === 'deactivation'))) &&
    (value.linkedInputBatch === undefined || isBatchId(value.linkedInputBatch)) &&
    (value.linkedSeekSequence === undefined ||
      (value.linkedInputBatch !== undefined && typeof value.linkedSeekSequence === 'number' &&
        Number.isSafeInteger(value.linkedSeekSequence) && value.linkedSeekSequence >= 0)) &&
    (value.activeCodeBatch === undefined || isBatchId(value.activeCodeBatch)) &&
    (value.captureClock === undefined ||
      (isPlainObject(value.captureClock) && isString(value.captureClock.sessionId) &&
        typeof value.captureClock.enabled === 'boolean' &&
        typeof value.captureClock.ready === 'boolean')) &&
    (value.documentEditable === undefined ||
      typeof value.documentEditable === 'boolean') &&
    (value.activeMode === 'code' || value.activeMode === 'label') &&
    (value.customLayout === null || isCodeWindowLayout(value.customLayout)) &&
    isStringArray(value.teamNames) &&
    (value.firstTeamName === undefined || isString(value.firstTeamName)) &&
    Array.isArray(value.activeActions) &&
    value.activeActions.every(isActionDefinition) &&
    isRecordingMap(value.activeRecordings) &&
    (value.verifiedStandalone === undefined || value.verifiedStandalone === true) &&
    (value.observerReady === undefined || value.observerReady === true) &&
    (value.statisticalPush === undefined ||
      (!value.writerView && Array.isArray(value.statisticalPush) && value.statisticalPush.length<=64 &&
       value.statisticalPush.every(validStatOperation))) &&
    (value.inferredNativeLinks === undefined || typeof value.inferredNativeLinks === "boolean") &&
    (value.activeCanvasButtonIds === undefined ||
      isStringArray(value.activeCanvasButtonIds)) &&
    (value.activeCodeGuards === undefined ||
      (Array.isArray(value.activeCodeGuards) &&
        value.activeCodeGuards.every(item => isPlainObject(item) &&
          isString(item.buttonId) && isString(item.guard) && /^[A-Za-z0-9]+$/.test(item.guard)))) &&
    (value.primaryAction === null || isString(value.primaryAction)) &&
    isBooleanMap(value.activeLabelButtons) &&
    typeof value.isRecording === 'boolean' &&
    isLabelSelections(value.labelSelections) &&
    Array.isArray(value.selectedTimelineLabels) &&
    value.selectedTimelineLabels.every(isTimelineLabel) &&
    (value.statusMessage === null || isString(value.statusMessage)) &&
    Array.isArray(value.hotkeys) &&
    value.hotkeys.every(isHotkeyConfig) &&
    (value.codeWindowResumeMode === undefined ||
      (isString(value.codeWindowDocumentId) && value.codeWindowDocumentId.length > 0 &&
        (value.codeWindowResumeMode === 'code' || value.codeWindowResumeMode === 'label' ||
          value.codeWindowResumeMode === 'edit' || value.codeWindowResumeMode === 'report'))) &&
    (value.codeWindowDocumentId === undefined || isString(value.codeWindowDocumentId)) &&
    (value.codeWindowFilePath === undefined ||
      isString(value.codeWindowFilePath))
  );
};

const isTargetName=(value:unknown):boolean=>isString(value)&&value.length<=255&&!!value.trim();

export function isWriterInput(value: unknown): value is WriterInput {
  return (
    isPlainObject(value) &&
    (value.type === 'request-sync' ||
      value.type === 'capture-clock' ||
      value.type === 'writer-history' ||
      value.type === 'select-label-source' ||
      value.type === 'open-linked-labels' ||
      value.type === 'finish-active-codes' ||
      value.type === 'answer-code-note' ||
      value.type === 'set-live-note' ||
      (value.type === 'custom-button-click' && !!value.documentId) ||
      (isBatchId(value.documentId) &&
        (value.type === 'layout-updated' ||
          (value.type === 'save-layout' && value.filePath === undefined) ||
          (value.type === 'document-mode' && value.mode !== 'label')))) &&
    isCodingPanelWindowCommand(value)
  );
}

export const isCodingPanelWindowCommand = (
  value: unknown,
): value is CodingPanelWindowCommand => {
  if (!isPlainObject(value) || !isString(value.type)) return false;

  if (value.type === 'writer-input') return isBatchId(value.view) && isWriterInput(value.input);
  if (value.type === 'writer-foreground') return isBatchId(value.view) && typeof value.active === 'boolean';
  if (value.type === 'writer-closed') return isBatchId(value.view);
  if (value.type==='writer-reader') return isBatchId(value.view) && isPlainObject(value.input) &&
    (value.input.type==='linked-label'||value.input.type==='close-linked-labels'||value.input.type==='request-sync') && isCodingPanelWindowCommand(value.input);
  if(value.type==='prepare-capture-pair')return isString(value.documentId)&&!!value.documentId&&isString(value.sessionId)&&!!value.sessionId;
  if (value.type==='statistical-push')return isString(value.documentId)&&!!value.documentId&&isBatchId(value.ticket);
  if (value.type==='writer-history') return isBatchId(value.documentId) && (value.direction==='undo'||value.direction==='redo');
  if (value.type === 'open-writer') return isString(value.documentId) && !!value.documentId &&
    (value.resume === undefined || (isBatchId(value.resume) && value.target === undefined)) &&
    (value.target===undefined || (isPlainObject(value.target) && isString(value.target.lease) && isTargetName(value.target.name)));
  if (value.type === 'request-sync' || value.type === 'open-label-report') {
    return true;
  }

  if (value.type === 'select-label-source') return isString(value.documentId) && !!value.documentId &&
    isBatchId(value.token) && isBatchId(value.id) && isSourceName(value.name);
  if (value.type === 'open-linked-labels') return isString(value.documentId) && !!value.documentId;
  if (value.type === 'close-linked-labels') return isBatchId(value.token);
  if (value.type === 'linked-label') return isBatchId(value.token) && isBatchId(value.batch) &&
    isString(value.buttonId) && !!value.buttonId;
  if (value.type === 'label-step') return isLabelStep(value);
  if (value.type === 'end-label-navigation') return true;

  if (value.type === 'answer-code-note') {
    return isString(value.documentId) && !!value.documentId && isPendingLiveNote(value.note);
  }
  if (value.type === 'set-live-note') {
    return isString(value.documentId) && value.documentId.length > 0 &&
      isBatchId(value.batch) && isPendingLiveNote(value.note);
  }

  if (value.type === 'finish-active-codes') {
    return isString(value.documentId) && value.documentId.length > 0 &&
      isBatchId(value.batch) && (value.action === 'close' || value.action === 'cancel');
  }

  if (value.type === 'capture-clock') {
    return isString(value.sessionId) && isString(value.documentId) &&
      typeof value.enabled === 'boolean';
  }

  if (value.type === 'document-mode') {
    return isString(value.documentId) && ['code','label','edit','report'].some(mode => mode === value.mode);
  }

  if (value.type === 'set-mode') {
    return value.mode === 'code' || value.mode === 'label';
  }

  if (value.type === 'layout-updated') {
    return (
      (value.documentId === undefined || isString(value.documentId)) &&
      isCodeWindowLayout(value.layout)
    );
  }

  if (value.type === 'save-layout') {
    return (
      (value.documentId === undefined || isString(value.documentId)) &&
      isCodeWindowLayout(value.layout) &&
      typeof value.saveAs === 'boolean' &&
      (value.filePath === undefined || isString(value.filePath))
    );
  }

  if (value.type === 'hotkey-key-down' || value.type === 'hotkey-key-up') {
    return isString(value.hotkeyId);
  }

  if (
    value.type === 'custom-button-click' ||
    value.type === 'remove-selected-label'
  ) {
    return isString(value.buttonId) && (value.documentId === undefined || isString(value.documentId)) &&
      (value.linkedInputBatch === undefined ||
        (value.type === 'custom-button-click' && !!value.documentId && isBatchId(value.linkedInputBatch))) &&
      (value.switchBatch === undefined || isBatchId(value.switchBatch)) &&
      (value.periodTitle === undefined || (isString(value.periodTitle) && value.periodTitle.length <= 1042)) &&
      (value.periodGroup === undefined || (isString(value.periodTitle) &&
        isString(value.periodGroup) && value.periodGroup.length <= 1042));
  }

  if (value.type === 'action-click') {
    return isString(value.teamName) && isString(value.actionName);
  }

  if (value.type === 'label-select') {
    return (
      isString(value.actionName) &&
      isString(value.groupName) &&
      isString(value.option)
    );
  }

  return false;
};
