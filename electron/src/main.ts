import { existingSportscodeWorkingSession } from './ipc/sportscodeWorkingPackage';
import { registerDocumentOpenRoute } from './menu/openDocument';
import { getValidatedEventSenderWindow } from './ipc/windowSenderGuards';
import { nativePlaybackProvider } from './nativePlayback/nativePlaybackStartup';
import { registerCommandLeftApplication } from './nativeInput/commandLeftApplication';
import { registerEventDetectionWindowHandlers } from './eventDetectionWindow';
import { registerLiveCaptureHandlers } from './liveCapture/captureHandlers';
import { registerDocumentWindowTitle } from './documentWindowPresentation';
import { registerApplicationWindowActivation } from './applicationWindowActivation';
import { initialDocument, startupWindow } from './initialDocument';
import { getRendererUrl } from './rendererUrl';
import { sendPackageOpenWhenReady } from './packageOpenDelivery';
import {
  app,
  BrowserWindow,
  ipcMain,
  session,
  type IpcMainEvent,
} from 'electron';
import * as path from 'path';
import { getFfmpegPath } from './mediaTools';
import { registerShortcuts } from './shortCutKey';
import { refreshAppMenu, setRecentPackagePaths } from './menuBar';
import { registerSettingsHandlers, loadSettings } from './settingsManager';
import {
  registerAnalysisWindowHandlers,
  setAnalysisMainWindowRef,
  sendAnalysisDashboardFileToWindow,
} from './analysisWindow';
import {
  registerCodingPanelWindowHandlers,
  setCodingPanelMainWindowRef,
} from './codingPanelWindow';
import {
  registerPlaylistHandlers,
  setMainWindowRef,
  setFfmpegPath,
  sendPlaylistFileToWindow,
  closePlaylistWindowsForMainWindow,
} from './playlistWindow';
import { registerSettingsWindowHandlers } from './settingsWindow';
import { applyWindowSecurity } from './windowSecurity';
import {
  registerCodeWindowHandlers,
  setPendingCodeWindowExternalOpen,
} from './ipc/codeWindowHandlers';
import { registerDashboardHandlers } from './ipc/dashboardHandlers';
import { registerEventDetectionHandlers } from './ipc/eventDetectionHandlers';
import { registerExportHandlers } from './ipc/exportHandlers';
import { nativeClipExportProvider } from './nativeExport/nativeClipExportStartup';
import { registerExportProgressWindowHandlers } from './exportProgressWindow';
import { registerFileHandlers } from './ipc/fileHandlers';
import { registerLlamaHandlers } from './ipc/llamaHandlers';
import { registerLegacyFileAccessHandlers } from './ipc/legacyFileAccessHandlers';
import { registerMenuStateHandlers } from './ipc/menuStateHandlers';
import { registerPackageHandlers } from './ipc/packageHandlers';
import { registerPackageSessionHandlers } from './ipc/packageSessionHandlers';
import { registerReportHandlers } from './ipc/reportHandlers';
import { registerSyncHandlers } from './ipc/syncHandlers';
import { registerWindowEventHandlers } from './ipc/windowEventHandlers';
import { registerYoutubeEmbedClientIdentity } from './youtubeEmbedIdentity';
import { registerLoopbackAudioCapture } from './loopbackAudioCapture';
import {
  registerTimelineWindowHandlers,
  setTimelineMainWindowRef,
} from './timelineWindow';
import {
  closePackageSessionWindows,
  createPackageSession,
  focusPackageSession,
  getEmptyPackageSession,
  getPackageSessions,
  getPackageSessionForPackagePath,
  getPackageSessionForWindow,
  removePackageSession,
  reservePackageSession,
} from './packageSessionRegistry';
import { createExternalOpenQueue } from './packageOpenQueue';
import {
  getExternalOpenArguments,
  isExternalPackagePath,
} from './externalOpenArguments';
import { createPackageOpenRouter } from './packageOpenRouter';
import { registerTimelineCloseProtection } from './timelineCloseProtection';
import { registerScrubPreviewHandlers } from './scrubPreview/handlers';
import { registerPlaybackCacheHandlers } from './playbackCache/cacheHandlers';
import { holdPlaybackCaches } from './playbackCache/cacheSessionController';
import {
  registerNativePlaybackHandlers,
  holdNativePlayback,
} from './nativePlayback/nativePlaybackHandlers';

if (app?.commandLine) {
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
}

const getResolvedFfmpegPath = (): string => {
  const ffmpegPath = getFfmpegPath();
  if (!ffmpegPath) {
    throw new Error(
      'ffmpeg binary not found. Please ensure a media toolchain is available.',
    );
  }

  if (app.isPackaged) {
    return ffmpegPath.replace('app.asar', 'app.asar.unpacked');
  }

  return ffmpegPath;
};

const mainURL = getRendererUrl('');
const preloadPath = path.join(__dirname, 'preload.js');

const pendingFiles = getExternalOpenArguments(process.argv.slice(1));
let mainWindow: BrowserWindow | null = null;

const registerMainIpcHandlers = (): void => {
  registerWindowEventHandlers({
    onHotkeysUpdated: () => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        return;
      }

      loadSettings().then((updatedSettings) => {
        if (!mainWindow || mainWindow.isDestroyed()) {
          return;
        }
        registerShortcuts(mainWindow, updatedSettings.hotkeys);
      });
    },
    onRecentPackagesUpdated: (paths: string[]) => {
      setRecentPackagePaths(paths);
      refreshAppMenu();
    },
  });

  registerFileHandlers({ getMainWindow: () => mainWindow });
  registerReportHandlers({
    mainURL,
    preloadPath,
    applyWindowSecurity,
  });
  registerDashboardHandlers({ getMainWindow: () => mainWindow });
  registerCodeWindowHandlers({ getMainWindow: () => mainWindow });
  registerExportHandlers({
    getMainWindow: () => mainWindow,
    getFfmpegPath: getResolvedFfmpegPath,
    nativeClipExporter: nativeClipExportProvider(),
  });
  registerEventDetectionHandlers();
  registerLlamaHandlers();
};

const createWindow = async (): Promise<BrowserWindow> => {
  const window = new BrowserWindow({
    width: 1400,
    height: 1000,
    icon: path.join(__dirname, '../../public/icon.icns'),
    webPreferences: {
      // Chromium 150 gates the real audio selection API behind this one feature.
      // Needed for verified multi-track cache switches; no OS permission change.
      enableBlinkFeatures:
        process.platform === 'darwin' ? 'AudioVideoTracks' : undefined,
      preload: preloadPath,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      // Timeline remains interactive while this window owns media decoding and RAF clocks.
      backgroundThrottling: false,
    },
  });

  registerDocumentWindowTitle(window, '再生画面');
  registerYoutubeEmbedClientIdentity(window.webContents.session);
  applyWindowSecurity(window);
  // Capture ownership while the window is live: `closed` runs after destruction.
  const packageSession = createPackageSession(window);
  timelineCloseProtection.protect(window);
  const document = initialDocument(window);
  const preloadReadyTimeout = setTimeout(() => {
    if (!window.isDestroyed()) {
      console.error(
        '[main] preload did not signal ready within 5 seconds. window.electronAPI may be unavailable.',
      );
    }
  }, 5_000);
  const handlePreloadReady = (event: IpcMainEvent) => {
    if (event.sender !== window.webContents) {
      return;
    }
    document.bridge();
    clearTimeout(preloadReadyTimeout);
    ipcMain.removeListener('preload:ready', handlePreloadReady);
  };
  ipcMain.on('preload:ready', handlePreloadReady);
  window.on('closed', () => {
    clearTimeout(preloadReadyTimeout);
    ipcMain.removeListener('preload:ready', handlePreloadReady);
    closePlaylistWindowsForMainWindow(window);
    closePackageSessionWindows(packageSession);
    removePackageSession(packageSession);
  });
  mainWindow = window;
  setMainWindowRef(window);
  setAnalysisMainWindowRef(window);
  setCodingPanelMainWindowRef(window);
  setTimelineMainWindowRef(window);
  // The menu is independent of hotkeys. Install it before the launcher can
  // accept input, even when the first settings read is still pending.
  refreshAppMenu();
  try {
    await document.load(mainURL);
  } catch (error) {
    if (!window.isDestroyed()) window.close();
    throw error;
  }

  const settings = await loadSettings();
  if (!window.isDestroyed()) registerShortcuts(window, settings.hotkeys);

  return window;
};

registerLegacyFileAccessHandlers({ getMainWindow: () => mainWindow });
registerPackageHandlers();
registerPackageSessionHandlers();
registerPlaybackCacheHandlers();
registerScrubPreviewHandlers();
registerNativePlaybackHandlers(
  nativePlaybackProvider(path.resolve(__dirname, '../..')),
);
registerCommandLeftApplication();
registerSyncHandlers();
registerMenuStateHandlers();
registerSettingsHandlers();
registerPlaylistHandlers();
registerSettingsWindowHandlers();
registerAnalysisWindowHandlers();
registerCodingPanelWindowHandlers();
registerExportProgressWindowHandlers();
registerEventDetectionWindowHandlers();
registerMainIpcHandlers();

try {
  setFfmpegPath(getResolvedFfmpegPath());
} catch (error) {
  console.error('Failed to set FFmpeg path:', error);
}

const handleFileOpen = (
  filePath: string,
  targetWindow: BrowserWindow | null = mainWindow,
): void => {
  if (!targetWindow || targetWindow.isDestroyed()) {
    console.warn('Main window not ready, queueing file open:', filePath);
    return;
  }

  const ext = path.extname(filePath).toLowerCase();

  if (ext === '.stpl' || ext === '.json') {
    sendPlaylistFileToWindow(filePath, targetWindow);
  } else if (ext === '.stad') {
    void sendAnalysisDashboardFileToWindow(filePath, targetWindow);
  } else if (ext === '.stcw' || ext === '.cwcode2sc') {
    setPendingCodeWindowExternalOpen(filePath, targetWindow);
    targetWindow.webContents.send('open-code-window-file', filePath);
  } else if (isExternalPackagePath(filePath)) {
    sendPackageOpenWhenReady(targetWindow, filePath);
  }
};

const getCurrentMainWindow = (): BrowserWindow | null => {
  const focusedWindow = BrowserWindow.getFocusedWindow();
  const focusedSession = getPackageSessionForWindow(focusedWindow);
  if (focusedSession?.mainWindow && !focusedSession.mainWindow.isDestroyed()) {
    return focusedSession.mainWindow;
  }
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;
  return (
    getPackageSessions().find((session) => !session.mainWindow.isDestroyed())
      ?.mainWindow ?? null
  );
};

const focusWindow = (window: BrowserWindow): void => {
  const session = getPackageSessionForWindow(window);
  if (session) {
    focusPackageSession(session);
    return;
  }
  if (window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  if (!window.isVisible()) window.show();
  window.focus();
};

const openPackageInSession = createPackageOpenRouter({
  findByPath: getPackageSessionForPackagePath,
  findEmpty: getEmptyPackageSession,
  createWindow,
  reserve: reservePackageSession,
  focus: focusPackageSession,
  sendOpen: handleFileOpen,
  closeUnusedWindow: (window) => {
    if (!window.isDestroyed()) window.close();
  },
});

registerLiveCaptureHandlers({ openPackage: openPackageInSession });
// Register after capture's before-quit listener: active recording first finishes
// its existing stop handshake, then retries quit through Timeline preparation.
const timelineCloseProtection = registerTimelineCloseProtection({
  beforeClose: async (windows, kind) => {
    const releaseNative = await holdNativePlayback(windows, kind);
    try {
      const releaseCaches = await holdPlaybackCaches(windows, kind);
      return () => {
        releaseCaches();
        releaseNative();
      };
    } catch (error) {
      releaseNative();
      throw error;
    }
  },
  rendererUrl: mainURL,
  requiresPersistence: (window) =>
    getPackageSessionForWindow(window)?.packagePath != null,
});
registerTimelineWindowHandlers(timelineCloseProtection.isPreparedAppQuit);

const routeExternalOpen = async (filePath: string, owner?: BrowserWindow): Promise<void> => {
  if (isExternalPackagePath(filePath)) {
    const existing = await existingSportscodeWorkingSession(
      app.getPath('userData'), filePath,
      getPackageSessions().flatMap((session) => session.packagePath ? [session.packagePath] : []),
    );
    await openPackageInSession(existing ?? filePath);
    return;
  }

  let targetWindow = owner ? getPackageSessionForWindow(owner)?.mainWindow : getCurrentMainWindow();
  if (owner && !targetWindow) return;
  if (!targetWindow) {
    targetWindow = await createWindow();
  }
  focusWindow(targetWindow);
  handleFileOpen(filePath, targetWindow);
};

registerDocumentOpenRoute(routeExternalOpen);
ipcMain.on('document:drop-code-window', (event, filePath:unknown) => {
  const owner = getValidatedEventSenderWindow(event);
  if (!owner || typeof filePath !== 'string' || !path.isAbsolute(filePath) || !/\.(stcw|cwcode2sc)$/i.test(filePath)) return;
  void routeExternalOpen(filePath, owner);
});

const externalOpenQueue = createExternalOpenQueue({
  route: async (filePath) => {
    // The initial empty window is shared by the first external package open.
    // Waiting here also prevents an open-file event during startup from
    // creating a second unnecessary window.
    const pending = launcher.current();
    if (pending) await pending;
    await routeExternalOpen(filePath);
  },
  onError: () => {
    console.error('[main] Failed to route external file open.');
  },
});
for (const filePath of pendingFiles) externalOpenQueue.enqueue(filePath);

const enqueueExternalOpen = (filePath: string): void => {
  externalOpenQueue.enqueue(filePath);
  if (app.isReady()) void externalOpenQueue.drain();
};

const hasSingleInstanceLock = app.requestSingleInstanceLock();

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  enqueueExternalOpen(filePath);
});

if (hasSingleInstanceLock) {
  app.on('second-instance', (_event, commandLine) => {
    for (const filePath of getExternalOpenArguments(commandLine)) {
      enqueueExternalOpen(filePath);
    }
  });
}

const launcher = startupWindow({
  create: createWindow,
  empty: () => BrowserWindow.getAllWindows().length === 0,
  drain: () => externalOpenQueue.drain(),
  onFailure: () => console.error('[main] Initial window did not finish loading.'),
});

app.whenReady().then(async () => {
  if (!hasSingleInstanceLock) {
    // Electron already handed this process's argv to the primary instance.
    // Do not leave a second, windowless process running after a shell open.
    app.quit();
    return;
  }
  const disposeActivation = registerApplicationWindowActivation();
  app.once('will-quit', disposeActivation);
  registerLoopbackAudioCapture(session.defaultSession);
  app.on('activate', launcher.activate);
  await launcher.open();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
