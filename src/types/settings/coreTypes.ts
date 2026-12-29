import type { NativeShortcut, CopiedRecordingKey } from './nativeShortcut';
import type { NativeButtonOrigin, NativeDraft } from './nativeDraft';

export interface ActionGroup {
  groupName: string;
  options: string[];
}

export interface ActionDefinition {
  action: string;
  results: string[];
  types: string[];
  groups?: ActionGroup[];
  hotkey?: string;
}

export interface HotkeyConfig {
  id: string;
  label: string;
  key: string;
  disabled?: boolean;
  /** Runtime-only identity for an archived character and physical position. */
  recordingKeyId?: string;
  /** Runtime-only. In Label mode a manual Code chord can still collide. */
  recordingConflictOnly?: boolean;
}

export interface CodeWindowButton {
  /** Only in the focused Code Window, with matching character and physical key. */
  copiedRecordingKey?: CopiedRecordingKey;
  copiedShortcutEvent?: NativeShortcut;
  id: string;
  type: 'action' | 'label' | 'native' | 'toggle' | 'inactive' | 'movie';
  nativeOrigin?: NativeButtonOrigin;
  name: string;
  /** Optional script lookup ID, distinct from this button's stable runtime ID. */
  scriptIdentifier?: string;
  /** Original source text; storage alone does not enable execution. */
  scriptSource?: string;
  /** Show the existing local SHOW result on the coding canvas; off by default. */
  showScriptOutput?: boolean;
  /** Explicit Report preview preferences, independent of nativeOrigin. */
  reportChartView?: import('./reportChartView').ReportChartView;
  labelValue?: string;
  labelTargetMode?: 'linked';
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  textColor?: string;
  textAlign?: 'left' | 'center' | 'right';
  borderRadius?: number;
  hotkey?: string;
  workingBehavior?: import('./workingBehavior').WorkingBehavior;
  workingAppearance?: import('./workingAppearance').WorkingAppearance;
  workingShortcut?: import('./workingShortcut').WorkingShortcut;
  showHotkey?: boolean;
  team?: 'team1' | 'team2' | 'shared';
  groupId?: string;
  fontSize?: number;
  /** Seconds to include before an action button is activated. */
  leadTimeSeconds?: number;
  /** In single-click mode this is the duration after activation, not stop padding. */
  /** Explicit STCW Code behaviour. Missing keeps manual Live Notes. */
  notePrompt?: 'activation' | 'deactivation';
  recordingMode?: 'single-click';
  extendOnRepeat?: boolean;
  /** Seconds to include after manual stop or single-click activation. */
  lagTimeSeconds?: number;
}

export interface ButtonLink {
  id: string;
  fromButtonId: string;
  toButtonId: string;
  type: 'exclusive' | 'deactivate' | 'activate' | 'start' | 'sequence' | 'label-before' | 'label-after';
}

export interface ActionLink {
  id: string;
  from: string;
  to: string;
  type: 'exclusive' | 'deactivate' | 'activate';
  description?: string;
}

export interface TeamArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CodeWindowLayout {
  report?: import('./codeWindowReport').CodeWindowReport;
  nativeDraft?: NativeDraft;
  id: string;
  name: string;
  canvasWidth: number;
  canvasHeight: number;
  workingCanvasBaseHeight?: number;
  workingLinks?: import('./workingLinks').WorkingLink[];
  buttons: CodeWindowButton[];
  buttonLinks?: ButtonLink[];
  splitByTeam?: boolean;
  team1Area?: TeamArea;
  team2Area?: TeamArea;
}

export type ThemeMode = 'light' | 'dark' | 'system';
export type DashboardMetric = 'count' | 'duration';
export type DashboardChartType = 'bar' | 'stacked' | 'pie';
export type DashboardCalcMode = 'raw' | 'percentTotal' | 'difference';
export type DashboardAnalysisMode =
  | 'standard'
  | 'trend'
  | 'histogram'
  | 'rolling'
  | 'outlier';

export interface DashboardSeriesFilter {
  team?: string;
  teamRole?: 'team1' | 'team2';
  action?: string;
  labelGroup?: string;
  labelValue?: string;
}

export interface DashboardSeriesDefinition {
  id: string;
  name: string;
  filters: DashboardSeriesFilter;
}

export interface AnalysisDashboardWidget {
  id: string;
  title: string;
  chartType: DashboardChartType;
  metric: DashboardMetric;
  analysisMode?: DashboardAnalysisMode;
  primaryAxis: import('../analysis/matrix').MatrixAxisConfig;
  seriesEnabled: boolean;
  seriesAxis: import('../analysis/matrix').MatrixAxisConfig;
  colSpan: 4 | 6 | 12;
  limit?: number;
  dataMode?: 'axis' | 'series';
  series?: DashboardSeriesDefinition[];
  calc?: DashboardCalcMode;
  widgetFilters?: DashboardSeriesFilter;
  timeBucketSec?: number;
  histogramBinSec?: number;
  rollingWindow?: number;
  outlierIqrMultiplier?: number;
}

export interface AnalysisDashboard {
  id: string;
  name: string;
  widgets: AnalysisDashboardWidget[];
}

export interface AnalysisDashboardConfig {
  dashboards: AnalysisDashboard[];
  activeDashboardId: string;
}

export interface AIAnalysisSettings {
  provider: 'llama.cpp';
  baseUrl: string;
  model: string;
  temperature: number;
  topK: number;
  embeddingEnabled: boolean;
  teamLabelGroup?: string;
  retrieverPreset?: 'balanced' | 'labels' | 'memo' | 'time';
}

export interface AppSettings {
  reviewFlags?: import('./reviewFlags').FlagPreferences;
  themeMode: ThemeMode;
  hotkeys: HotkeyConfig[];
  language: string;
  codingPanel?: {
    defaultMode: 'code' | 'label';
    toolbars: Array<{
      id: string;
      label: string;
      mode: 'code' | 'label';
      enabled: boolean;
      plugin?: 'matrix' | 'script' | 'organizer';
    }>;
    actionLinks?: ActionLink[];
    codeWindows?: CodeWindowLayout[];
    activeCodeWindowId?: string;
  };
  analysisDashboard?: AnalysisDashboardConfig;
  aiAnalysis?: AIAnalysisSettings;
}
