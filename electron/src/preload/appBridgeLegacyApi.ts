import type { IpcRenderer } from 'electron';
import type { IElectronAPI, PackageDatas } from '../../../src/renderer';
import type { PackageOpenPreparationResult } from '../../../src/types/package/migration';
import { isStringArray } from '../../../src/types/ipc/shared';
import { invokeWithFallback } from './appBridge.compat';

export type AppBridgeLegacyKeys =
  | 'openFile'
  | 'openVideoFiles'
  | 'openDirectory'
  | 'endReportSelection'
  | 'sendReportSelection'
  | 'chooseReportPackages'
  | 'selectPackagePath'
  | 'readSportscodeXml'
  | 'selectSportscodeBundle'
  | 'importSportscodePackage'
  | 'importNativeSportscodePackage'
  | 'exportTimeline'
  | 'createPackage'
  | 'preparePackageForOpen'
  | 'saveSyncData'
  | 'extractAudioWavForSync'
  | 'extractLocalAudioWindow'
  | 'applyClipTimeline'
  | 'resolveMediaTimelines'
  | 'readMediaFrameWindow'
  | 'beginLoopbackAudioCapture'
  | 'endLoopbackAudioCapture'
  | 'checkFileExists'
  | 'readJsonFile'
  | 'setManualModeChecked';

export const createAppBridgeLegacyApi = (
  ipcRenderer: IpcRenderer,
): Pick<IElectronAPI, AppBridgeLegacyKeys> => {
  return {
    endReportSelection: (key) => ipcRenderer.invoke('report:end-selection', key),
    sendReportSelection: (groups) => ipcRenderer.invoke('report:send-selection', groups),
    chooseReportPackages: (mode) => mode === 'folder'
      ? ipcRenderer.invoke('report:choose-packages', 'folder')
      : ipcRenderer.invoke('report:choose-packages'),
    selectPackagePath: () => ipcRenderer.invoke('package:select-path'),
    selectSportscodeBundle: (selected, direct) =>
      direct === undefined
        ? ipcRenderer.invoke('sportscode:select-bundle', selected)
        : ipcRenderer.invoke('sportscode:select-bundle', selected, direct),
    readSportscodeXml: (file) =>
      ipcRenderer.invoke('sportscode:read-xml', file),
    importSportscodePackage: (request) =>
      ipcRenderer.invoke('sportscode:import-package', request),
    importNativeSportscodePackage: (request) =>
      ipcRenderer.invoke('sportscode:import-native-package', request),
    openFile: async () => {
      try {
        const filePath = await invokeWithFallback<string>(
          ipcRenderer,
          'files:open-video-file',
          'open-file',
        );
        return filePath ?? '';
      } catch (error) {
        console.error('Error:', error);
        return '';
      }
    },
    openVideoFiles: async () => {
      try {
        const paths: unknown = await ipcRenderer.invoke(
          'files:open-video-files',
        );
        return isStringArray(paths) ? paths : [];
      } catch (error) {
        console.error('Error selecting video files:', error);
        return [];
      }
    },
    openDirectory: async () => {
      try {
        const filePath = await invokeWithFallback<string>(
          ipcRenderer,
          'files:open-directory',
          'open-directory',
        );
        return filePath ?? '';
      } catch (error) {
        console.error('Error:', error);
        return '';
      }
    },
    exportTimeline: async (filePath: string, source: unknown) => {
      try {
        await invokeWithFallback<void>(
          ipcRenderer,
          'timeline:export-json',
          'export-timeline',
          filePath,
          source,
        );
      } catch (error) {
        console.error('Error exporting timeline:', error);
      }
    },
    createPackage: async (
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
        }>;
        role?: 'primary' | 'secondary';
      }>,
      metaData: unknown,
    ) => {
      try {
        const packageDatas = await invokeWithFallback<PackageDatas>(
          ipcRenderer,
          'package:create',
          'create-package',
          directoryName,
          packageName,
          angles,
          metaData,
        );
        return packageDatas;
      } catch (error) {
        console.error('Error creating package:', error);
        throw error;
      }
    },
    preparePackageForOpen: async (
      packagePath: string,
      requestId?: string,
    ): Promise<PackageOpenPreparationResult> => {
      return ipcRenderer.invoke('package:prepare-open', packagePath, requestId);
    },
    saveSyncData: async (
      configPath: string,
      syncData: {
        syncOffset: number;
        isAnalyzed: boolean;
        confidenceScore?: number;
        angleOffsets?: number[];
      },
    ) => {
      try {
        return await invokeWithFallback<boolean>(
          ipcRenderer,
          'sync:save-data',
          'save-sync-data',
          configPath,
          syncData,
        );
      } catch (error) {
        console.error('saveSyncData error:', error);
        return false;
      }
    },
    extractAudioWavForSync: async (videoPath: string) => {
      try {
        return await invokeWithFallback<string | null>(
          ipcRenderer,
          'sync:extract-audio-wav',
          'extract-audio-wav-for-sync',
          videoPath,
        );
      } catch (error) {
        console.error('extractAudioWavForSync error:', error);
        return null;
      }
    },
    extractLocalAudioWindow: async (
      videoPath: string,
      startSeconds: number,
      durationSeconds: number,
    ) => {
      try {
        return await ipcRenderer.invoke(
          'sync:extract-audio-window',
          videoPath,
          startSeconds,
          durationSeconds,
        );
      } catch (error) {
        console.error('extractLocalAudioWindow error:', error);
        return null;
      }
    },
    readMediaFrameWindow: async (source, time) =>
      ipcRenderer.invoke('media:frame-window', source, time),
    resolveMediaTimelines: async (sources, parallel) =>
      ipcRenderer.invoke('media:resolve-timelines', sources, ...(parallel === undefined ? [] : [parallel])),
    applyClipTimeline: async (configPath, placements, angleOffsets) => {
      return ipcRenderer.invoke(
        'package:apply-clip-timeline',
        configPath,
        placements,
        angleOffsets,
      );
    },
    beginLoopbackAudioCapture: async () => {
      return ipcRenderer.invoke('sync:begin-loopback-audio-capture');
    },
    endLoopbackAudioCapture: async () => {
      await ipcRenderer.invoke('sync:end-loopback-audio-capture');
    },
    checkFileExists: async (filePath: string) => {
      try {
        return await invokeWithFallback<boolean>(
          ipcRenderer,
          'files:exists',
          'check-file-exists',
          filePath,
        );
      } catch (error) {
        console.error('Error checking file:', error);
        return false;
      }
    },
    readJsonFile: async (filePath: string) => {
      try {
        return await invokeWithFallback<unknown>(
          ipcRenderer,
          'files:read-json',
          'read-json-file',
          filePath,
        );
      } catch (error) {
        console.error('Error reading JSON file:', error);
        throw error;
      }
    },
    setManualModeChecked: async (checked: boolean) => {
      try {
        return await invokeWithFallback<boolean>(
          ipcRenderer,
          'menu:set-manual-mode-checked',
          'set-manual-mode-checked',
          checked,
        );
      } catch (error) {
        console.error('setManualModeChecked error:', error);
        return false;
      }
    },
  };
};
