import type { PackageOpenProgress } from './types/package/openProgress';
import type {
  FrameCaptureRequest,
  FrameCaptureResult,
} from './shared/analysis/frameCapture';
import type { MediaTimeline } from './shared/media/mediaTimeline';
import type { ILiveCaptureAPI } from './types/liveCapture';
import type { IEventDetectionWindowAPI } from './types/ipc/eventDetectionWindow';
import type { IPlaylistAPI } from './types/playlist/api';
import type { AnalysisView } from './types/analysis/view';
import type { AnalysisReportPayload } from './report/types';
import type { AppSettings } from './types/settings/coreTypes';
import type { IAnalysisWindowAPI } from './types/ipc/analysisWindow';
import type { ICodingPanelWindowAPI } from './types/ipc/codingPanelWindow';
import type { IEventDetectionAPI } from './types/ipc/eventDetection';
import type {
  ClipExportExecutionResult,
  ClipExportPayload,
} from './shared/clipExport/clipExportTypes';
import type { ExportProgressWindowState } from './types/ipc/exportProgressWindow';
import type { ITimelineWindowAPI } from './types/ipc/timelineWindow';
import type { ITimelinePersistenceAPI } from './types/ipc/timelinePersistence';
import type { PackageOpenPreparationResult } from './types/package/migration';
import type {
  NativeSportscodeImportRequest,
  SportscodeImportRequest,
  SportscodeXmlSource,
  SportscodeBundleSelection,
  DirectXmlTimeline,
} from './shared/timeline/sportscodeImport';

export interface LlamaModelInfo {
  name: string;
  path: string;
  sizeBytes: number;
  modifiedAt?: number;
}

export interface IElectronAPI {
  nativeCommandLeft?: {
    ready(): Promise<number | null>;
    claim(
      gesture: number,
      epoch: number,
    ): Promise<import('./types/ipc/nativeCommandLeft').NativeGesturePhase>;
    apply(
      gesture: number,
      epoch: number,
      intent: import('./types/ipc/nativePlayback').NativePlaybackIntent,
    ): Promise<void>;
    retire(gesture: number, epoch: number): Promise<boolean>;
    revoke(
      epoch: number,
    ): Promise<'revoked' | 'already-revoked' | 'pending' | 'rejected'>;
    onEvent(
      listener: (
        event:
          | import('./types/ipc/nativeCommandLeft').NativeCommandLeftEvent
          | null,
      ) => boolean,
    ): () => void;
    onOverflow(listener: (epoch: number | null) => void): () => void;
  };
  /** Present only in a Main-qualified embedded playback build. No native handles. */
  nativeSurface?: {
    bind: (
      canvasId: string,
      onFrame: (frame: {
        generation: string;
        seekId: number;
        pts: number;
        timescale: number;
      }) => void,
    ) => () => void;
  };
  nativePlayback: {
    reportFailure?: (
      owner: import('./types/ipc/nativePlayback').NativePlaybackOwner,
      failure: import('./types/ipc/nativePlaybackFailure').NativePlaybackFailure,
    ) => Promise<void>;
    onSnapshot: (
      owner: import('./types/ipc/nativePlayback').NativePlaybackOwner,
      listener: (
        snapshot:
          | import('./types/ipc/nativePlayback').NativePlaybackSnapshot
          | null,
      ) => void,
    ) => () => void;
    inspect: () => Promise<
      import('./types/ipc/nativePlayback').NativePlaybackAvailability
    >;
    open: (
      owner: import('./types/ipc/nativePlayback').NativePlaybackOwner,
    ) => Promise<void>;
    apply: (
      intent: import('./types/ipc/nativePlayback').NativePlaybackIntent,
    ) => Promise<void>;
    observe: (
      owner: import('./types/ipc/nativePlayback').NativePlaybackOwner,
    ) => Promise<import('./types/ipc/nativePlayback').NativePlaybackSnapshot>;
    close: (
      owner: import('./types/ipc/nativePlayback').NativePlaybackOwner,
    ) => Promise<import('./types/ipc/nativePlayback').NativePlaybackClosed>;
  };
  scrubPreview: {
    prepare: (request: import('./types/ipc/scrubPreview').ScrubPreviewRequest) => Promise<import('./types/ipc/scrubPreview').ScrubPreviewStrip | null>;
    validate: (token: string) => Promise<boolean>;
    release: (token: string) => Promise<void>;
  };
  playbackCache: {
    inspect: () => Promise<
      import('./types/ipc/playbackCache').PlaybackCacheSnapshot
    >;
    prepare: (
      request: import('./types/ipc/playbackCache').PlaybackCacheRequest,
    ) => Promise<void>;
    reuse: (
      request: import('./types/ipc/playbackCache').PlaybackCacheRequest,
    ) => Promise<void>;
    cancel: (
      request: import('./types/ipc/playbackCache').PlaybackCacheRequest,
    ) => Promise<void>;
    cleanup: (
      request: import('./types/ipc/playbackCache').PlaybackCacheRequest,
    ) => Promise<void>;
    candidate: (
      request: import('./types/ipc/playbackCache').PlaybackCacheRequest,
    ) => Promise<import('./types/ipc/playbackCache').PlaybackCacheCandidate>;
    selected: (
      request: import('./types/ipc/playbackCache').PlaybackCacheSelection,
    ) => Promise<void>;
  };
  timelinePersistence: ITimelinePersistenceAPI;
  liveCapture: ILiveCaptureAPI;
  openFile: () => Promise<string>;
  openVideoFiles: () => Promise<string[]>;
  resolveDroppedVideoFilePath: (file: File) => string;
  resolveDroppedPackagePath: (file: File) => string;
  openDirectory: () => Promise<string>;
  endReportSelection?: (key: string) => Promise<void>;
  sendReportSelection?: (groups: import('./types/ipc/reportPackage').ReportPick[]) => Promise<import('./types/ipc/reportPackage').ReportDelivery>;
  chooseReportPackages?: (mode?: 'folder') => Promise<import('./types/ipc/reportPackage').ReportPackage[]>;
  selectPackagePath: () => Promise<string>;
  selectSportscodeBundle: (
    selected?: string,
    direct?: DirectXmlTimeline,
  ) => Promise<SportscodeBundleSelection | null>;
  readSportscodeXml: (path: string) => Promise<SportscodeXmlSource>;
  importSportscodePackage: (
    request: SportscodeImportRequest,
  ) => Promise<PackageDatas>;
  importNativeSportscodePackage: (
    request: NativeSportscodeImportRequest,
  ) => Promise<PackageDatas>;
  exportTimeline: (filePath: string, source: unknown) => Promise<void>;
  createPackage: (
    directoryName: string,
    packageName: string,
    angles: Array<{
      id: string;
      name: string;
      clips: Array<{
        id: string;
        sourceKind: 'local' | 'youtube';
        source: string;
        gapBeforeSeconds: number;
        timelineStartSeconds?: number;
        durationSeconds?: number;
      }>;
      role?: 'primary' | 'secondary';
    }>,
    metaDataConfig: unknown,
  ) => Promise<PackageDatas>;
  preparePackageForOpen?: (
    packagePath: string,
    requestId?: string,
  ) => Promise<PackageOpenPreparationResult>;
  cancelPackageOpen?: (requestId: string) => Promise<boolean>;
  onPackageOpenProgress?: (
    callback: (state: PackageOpenProgress) => void,
  ) => () => void;
  onMenuShowStats: (
    callback: (requestedView?: AnalysisView) => void,
  ) => () => void;
  onTimelineUndo: (callback: () => void) => () => void;
  onTimelineRedo: (callback: () => void) => () => void;
  onMenuExportAnalysisRawCsv: (callback: () => void) => () => void;
  onMenuShowShortcuts: (callback: () => void) => () => void;
  onMenuExportClips: (callback: () => void) => () => void;
  notifyHotkeysUpdated: () => void;
  onAnalysisReportPayload: (
    callback: (message: {
      requestId?: string;
      payload?: AnalysisReportPayload;
    }) => void,
  ) => () => void;
  notifyAnalysisReportRenderReady: (requestId: string) => void;
  onResyncAudio: (callback: () => void) => void;
  onResetSync: (callback: () => void) => void;
  onManualSync: (callback: () => void) => void;
  offResyncAudio: (callback: () => void) => void;
  offResetSync: (callback: () => void) => void;
  offManualSync: (callback: () => void) => void;
  onSetSyncMode: (callback: (mode: 'auto' | 'manual') => void) => void;
  offSetSyncMode: (callback: (mode: 'auto' | 'manual') => void) => void;
  checkFileExists: (filePath: string) => Promise<boolean>;
  readJsonFile: (filePath: string) => Promise<unknown>;
  saveSyncData: (
    configPath: string,
    syncData: {
      syncOffset: number;
      isAnalyzed: boolean;
      confidenceScore?: number;
      angleOffsets?: number[];
    },
  ) => Promise<boolean>;
  readMediaFrameWindow: (
    source: string,
    time: number,
  ) => Promise<{ times: number[]; start: number; end: number }>;
  resolveMediaTimelines: (
    sources: string[],
    parallel?: {count:number;fingerprint:string;start:number;end:number},
  ) => Promise<Array<MediaTimeline | null>>;
  applyClipTimeline: (
    configPath: string,
    placements: Array<{
      clipId: string;
      timelineStartSeconds: number;
      durationSeconds?: number;
    }>,
    angleOffsets?: number[],
  ) => Promise<PackageDatas>;
  extractLocalAudioWindow: (
    videoPath: string,
    startSeconds: number,
    durationSeconds: number,
  ) => Promise<string | null>;
  beginLoopbackAudioCapture: () => Promise<boolean>;
  endLoopbackAudioCapture: () => Promise<void>;
  extractAudioWavForSync: (videoPath: string) => Promise<string | null>;
  setManualModeChecked: (checked: boolean) => Promise<boolean>;

  loadSettings: () => Promise<AppSettings>;
  saveSettings: (settings: AppSettings) => Promise<boolean>;
  resetSettings: () => Promise<AppSettings>;
  onOpenSettings: (callback: () => void) => void;
  offOpenSettings: (callback: () => void) => void;
  onSettingsUpdated: (
    callback: (settings: AppSettings) => void,
  ) => (() => void) | void;
  openSettingsWindow: () => Promise<void>;
  closeSettingsWindow: () => Promise<void>;
  isSettingsWindowOpen: () => Promise<boolean>;
  analysis: IAnalysisWindowAPI;
  codingPanelWindow: ICodingPanelWindowAPI;
  /** Automatic Timeline opening passes activate:false; explicit opens retain focus behavior. */
  timelineWindow: ITimelineWindowAPI;
  eventDetection: IEventDetectionAPI;
  eventDetectionWindow: IEventDetectionWindowAPI;
  llama: {
    generate: (payload: {
      prompt: string;
      model: string;
      temperature?: number;
      topP?: number;
      topK?: number;
      repeatPenalty?: number;
      maxTokens?: number;
      timeoutMs?: number;
      requestId?: string;
    }) => Promise<{
      text: string;
      stderr?: string;
      binaryPath?: string;
      modelPath?: string;
      durationMs?: number;
    }>;
    cancel: (requestId: string) => Promise<boolean>;
    listModels: () => Promise<LlamaModelInfo[]>;
    onProgress: (callback: (payload: unknown) => void) => void;
    offProgress: (callback: (payload: unknown) => void) => void;
  };
  setVideoWindowAspect?: (
    layout: { aspectRatio: number; width: number; height: number } | null,
  ) => void;
  setWindowTitle: (title: string) => void;
  bindPackageSession?: (
    packagePath: string,
    requestId?: string,
  ) => Promise<boolean>;
  releasePackageSession?: (
    packagePath: string,
    requestId?: string,
  ) => Promise<boolean>;
  previewClipExportText?: (
    request: import('./shared/clipExport/clipExportTypes').ClipExportTextPreviewRequest,
  ) => Promise<
    import('./shared/clipExport/clipExportTypes').ClipExportTextPreviewResult
  >;
  exportClipsWithOverlay?: (
    payload: ClipExportPayload,
  ) => Promise<ClipExportExecutionResult>;
  onExportProgressWindowState?: (
    callback: (state: ExportProgressWindowState) => void,
  ) => () => void;
  requestExportProgressWindowState?: () => Promise<ExportProgressWindowState | null>;
  cancelExportProgress?: (
    id: string,
  ) => Promise<import('./types/ipc/exportProgressWindow').CancelExportResult>;
  saveFileDialog: (
    defaultPath: string,
    filters: { name: string; extensions: string[] }[],
  ) => Promise<string | null>;
  openFileDialog: (
    filters: { name: string; extensions: string[] }[],
  ) => Promise<string | null>;
  openDashboardPackageDialog: (
    filters: { name: string; extensions: string[] }[],
  ) => Promise<string | null>;
  writeTextFile: (filePath: string, content: string) => Promise<boolean>;
  writeBinaryFile: (
    filePath: string,
    base64Content: string,
  ) => Promise<boolean>;
  captureWindowRegionAsPng: (
    rect: FrameCaptureRequest,
  ) => Promise<FrameCaptureResult | null>;
  writePdfFileFromHtml: (filePath: string, html: string) => Promise<boolean>;
  printAnalysisReportPdf: (
    filePath: string,
    payload: AnalysisReportPayload,
  ) => Promise<boolean>;
  readTextFile: (filePath: string) => Promise<string | null>;
  readBinaryFile: (filePath: string) => Promise<string | null>;
  saveDashboardPackage: (
    packagePath: string,
    content: string,
  ) => Promise<boolean>;
  readDashboardPackage: (packagePath: string) => Promise<string | null>;
  onExportTimeline: (callback: (format: string) => void) => () => void;
  onImportTimeline: (callback: () => void) => () => void;
  onCodingModeChange: (
    callback: (mode: 'code' | 'label') => void,
  ) => () => void;
  onOpenCodeWindowFile: (callback: () => void) => () => void;
  onCreateCodeWindowFile: (callback: (template?: 'lineout' | 'scrum') => void) => () => void;
  onCreateVideoPackage: (callback: () => void) => () => void;
  onOpenPackage: (callback: () => void) => () => void;
  onOpenRecentPackage: (callback: (path: string) => void) => () => void;
  updateRecentPackages: (paths: string[]) => void;
  playlist: IPlaylistAPI;
  codeWindow: {
    saveFile: (
      codeWindow: unknown,
      filePath?: string,
      protectedPaths?:string[],
    ) => Promise<string | null>;
    loadFile: (
      filePath?: string, activeWorkingPath?: string|string[], purpose?: 'palette',
    ) => Promise<{ codeWindow: unknown; filePath: string; nativeSource?: boolean; verifiedFamily?: true } | null>;
    onExternalOpen: (callback: (filePath: string) => void) => () => void;
    peekExternalOpen: () => Promise<string | null>;
    consumeExternalOpen: (expectedPath?: string) => Promise<string | null>;
  };
  onPackageDirectoryOpen: (callback: (dirPath: string) => void) => () => void;
}

export interface PackageDatas {
  timelinePath: string;
  tightViewPath: string;
  wideViewPath: string | null;
  angles: Array<{
    id: string;
    name: string;
    role?: 'primary' | 'secondary';
    absolutePath: string;
    relativePath?: string;
    sourceKind: 'local' | 'youtube';
    sourceUrl?: string;
    clips: Array<{
      id: string;
      sourceKind: 'local' | 'youtube';
      absolutePath?: string;
      relativePath?: string;
      sourceUrl?: string;
      gapBeforeSeconds: number;
      timelineStartSeconds?: number;
      durationSeconds?: number;
    }>;
  }>;
  metaDataConfigFilePath: string;
}

declare global {
  interface Window {
    electronAPI?: IElectronAPI;
  }
}
