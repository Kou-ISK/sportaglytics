import { withSurface } from './preload/withNativeSurface';
import { createEventDetectionWindowBridge } from './preload/eventDetectionWindowBridge';
import { createLiveCaptureBridge } from './preload/liveCaptureBridge';
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { IElectronAPI } from '../../src/renderer';
import { createAnalysisBridge } from './preload/analysisBridge';
import { createAppBridge } from './preload/appBridge';
import { createCodeWindowBridge } from './preload/codeWindowBridge';
import { createCodingPanelWindowBridge } from './preload/codingPanelWindowBridge';
import { createEventBridge } from './preload/eventBridge';
import { createEventDetectionBridge } from './preload/eventDetectionBridge';
import {
  createListenerStore,
  createRegisterListener,
} from './preload/listenerStore';
import { createPlaylistBridge } from './preload/playlistBridge';
import { createPackageOpenBridge } from './preload/packageOpenBridge';
import { createNativePlaybackBridge } from './preload/nativePlaybackBridge';
import { createNativeCommandLeftBridge } from './preload/nativeCommandLeftBridge';
import {
  nativePlaybackSnapshotChannel,
  nativePlaybackSnapshotAckChannel,
} from '../../src/types/ipc/nativePlayback';
import { scrubPreviewChannels } from '../../src/types/ipc/scrubPreview';
import { createPlaybackCacheBridge } from './preload/playbackCacheBridge';
import { createSettingsBridge } from './preload/settingsBridge';
import { createTimelineWindowBridge } from './preload/timelineWindowBridge';
import { createTimelinePersistenceBridge } from './preload/timelinePersistenceBridge';

contextBridge.exposeInMainWorld('versions', {
  node: () => process.versions.node,
  chrome: () => process.versions.chrome,
  electron: () => process.versions.electron,
});

const listenerStore = createListenerStore();
const registerListener = createRegisterListener(ipcRenderer, listenerStore);

try {
  ipcRenderer.setMaxListeners(50);
} catch {
  // noop
}

// Only a real OS drag yields a filesystem path. Keep this capability in the
// isolated preload rather than exposing a renderer method that accepts a path.
window.addEventListener('dragover', event => {
  if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
});
window.addEventListener('drop', event => {
  if (!event.isTrusted || event.dataTransfer?.files.length !== 1) return;
  const file = event.dataTransfer.files[0];
  if (!/\.(cwcode2sc|stcw)$/i.test(file.name)) return;
  const filePath = webUtils.getPathForFile(file);
  if (!filePath) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  ipcRenderer.send('document:drop-code-window', filePath);
}, true);

const electronAPI = {
  nativeCommandLeft: createNativeCommandLeftBridge(ipcRenderer),
  timelinePersistence: createTimelinePersistenceBridge(ipcRenderer),
  nativePlayback: createNativePlaybackBridge({
    acknowledge: (value) =>
      ipcRenderer.send(nativePlaybackSnapshotAckChannel, value),
    invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
    subscribe: (listener) => {
      const receive = (
        _event: Electron.IpcRendererEvent,
        value: unknown,
      ): void => listener(value);
      ipcRenderer.on(nativePlaybackSnapshotChannel, receive);
      return () => {
        ipcRenderer.removeListener(nativePlaybackSnapshotChannel, receive);
      };
    },
  }),
  scrubPreview: {
    prepare: (request) => ipcRenderer.invoke(scrubPreviewChannels.prepare, request),
    validate: (token) => ipcRenderer.invoke(scrubPreviewChannels.validate, token),
    release: (token) => ipcRenderer.invoke(scrubPreviewChannels.release, token),
  },
  playbackCache: createPlaybackCacheBridge(ipcRenderer),
  liveCapture: createLiveCaptureBridge(ipcRenderer),
  ...createAppBridge(ipcRenderer, registerListener),
  ...createEventBridge(registerListener, listenerStore),
  ...createSettingsBridge(ipcRenderer, listenerStore),
  ...createAnalysisBridge(ipcRenderer, listenerStore),
  eventDetectionWindow: createEventDetectionWindowBridge(ipcRenderer),
  ...createEventDetectionBridge(ipcRenderer, listenerStore),
  ...createPlaylistBridge(ipcRenderer, listenerStore),
  ...createCodeWindowBridge(ipcRenderer),
  ...createPackageOpenBridge(ipcRenderer),
  codingPanelWindow: createCodingPanelWindowBridge(ipcRenderer, listenerStore),
  timelineWindow: createTimelineWindowBridge(ipcRenderer, listenerStore),
  resolveDroppedPackagePath: (file: File): string => {
    try {
      const path = webUtils.getPathForFile(file);
      return path;
    } catch {
      return '';
    }
  },
  resolveDroppedVideoFilePath: (file: File): string => {
    try {
      const filePath = webUtils.getPathForFile(file);
      return /\.(?:mp4|mov|m4v|webm)$/i.test(filePath) ? filePath : '';
    } catch {
      return '';
    }
  },
} satisfies IElectronAPI;

contextBridge.exposeInMainWorld('electronAPI', withSurface(electronAPI));

try {
  ipcRenderer.send('preload:ready');
} catch {
  // noop
}
