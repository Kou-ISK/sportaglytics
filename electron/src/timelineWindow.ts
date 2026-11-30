import {
  getDocumentWindowPackageName,
  presentDocumentWindow,
  registerDocumentWindowTitle,
} from './documentWindowPresentation';
import { getRendererUrl } from './rendererUrl';
import { BrowserWindow, ipcMain } from 'electron';
import * as path from 'path';
import {
  TIMELINE_WINDOW_CHANNELS,
  isTimelineWindowOpenOptions,
  isTimelineWindowCommand,
  isTimelineWindowClockPayload,
  isTimelineWindowSyncPayload,
  type TimelineWindowCommand,
  type TimelineWindowClockPayload,
  type TimelineWindowSyncPayload,
} from '../../src/types/ipc/timelineWindow';
import { createTimelineSyncAdmission } from '../../src/shared/timelineSyncAdmission';
import { isEventFromWindow } from './ipc/windowSenderGuards';
import { applyWindowSecurity } from './windowSecurity';
import {
  createPackageSession,
  getPackageSessionForSender,
  getPackageSessionForWindow,
  registerAuxiliaryWindow,
  unregisterAuxiliaryWindow,
  type PackageSession,
} from './packageSessionRegistry';

interface TimelineSessionState {
  timelineWindow: BrowserWindow | null;
  lastBounds: Electron.Rectangle | null;
  clipExportReady: boolean;
  clipExportPending: boolean;
  syncAdmission: ReturnType<typeof createTimelineSyncAdmission>;
}

const states = new Map<string, TimelineSessionState>();
let defaultMainWindow: BrowserWindow | null = null;
let isPreparedAppQuit = (): boolean => false;
const tearingDown = new WeakSet<BrowserWindow>();

const TIMELINE_URL = getRendererUrl('/timeline');

export const setTimelineMainWindowRef = (window: BrowserWindow): void => {
  defaultMainWindow = window;
  createPackageSession(window);
};

const getSession = (window?: BrowserWindow | null): PackageSession | null => {
  const target = window ?? defaultMainWindow;
  if (!target || target.isDestroyed()) return null;
  return getPackageSessionForWindow(target) ?? createPackageSession(target);
};

const getSenderSession = (
  sender: Electron.WebContents,
): PackageSession | null =>
  getPackageSessionForSender(sender) ??
  getSession(BrowserWindow.fromWebContents(sender));

const getState = (session: PackageSession): TimelineSessionState => {
  const current = states.get(session.id);
  if (current) return current;
  const next: TimelineSessionState = {
    timelineWindow: null,
    lastBounds: null,
    clipExportReady: false,
    clipExportPending: false,
    syncAdmission: createTimelineSyncAdmission(),
  };
  states.set(session.id, next);
  session.mainWindow.once('closed', () => {
    states.delete(session.id);
  });
  return next;
};

const sendVisibility = (session: PackageSession, isOpen: boolean): void => {
  if (!session.mainWindow.isDestroyed()) {
    session.mainWindow.webContents.send(
      TIMELINE_WINDOW_CHANNELS.visibility,
      isOpen,
    );
  }
};

export const openTimelineWindow = async (
  mainWindow?: BrowserWindow | null,
  activate = true,
): Promise<void> => {
  const session = getSession(mainWindow);
  if (!session) return;
  const state = getState(session);
  if (state.timelineWindow && !state.timelineWindow.isDestroyed()) {
    presentDocumentWindow(state.timelineWindow, activate);
    return;
  }

  const timelineWindow = new BrowserWindow({
    show: false,
    width: state.lastBounds?.width ?? 1280,
    height: Math.max(300, state.lastBounds?.height ?? 430),
    x: state.lastBounds?.x,
    y: state.lastBounds?.y,
    minWidth: 720,
    minHeight: 300,
    title: 'タイムライン',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  registerDocumentWindowTitle(
    timelineWindow,
    'タイムライン',
    getDocumentWindowPackageName(session.mainWindow),
  );
  timelineWindow.once('ready-to-show', () =>
    presentDocumentWindow(timelineWindow, activate),
  );
  state.timelineWindow = timelineWindow;
  state.clipExportReady = false;
  registerAuxiliaryWindow(session, timelineWindow);
  applyWindowSecurity(timelineWindow);
  timelineWindow.webContents.on('did-start-loading', () => {
    state.clipExportReady = false;
  });
  timelineWindow.loadURL(TIMELINE_URL);
  timelineWindow.on('close', (event) => {
    if (
      session.packagePath &&
      !session.mainWindow.isDestroyed() &&
      !tearingDown.has(timelineWindow) &&
      !isPreparedAppQuit()
    ) {
      // The playback owner already coordinates renderer save and native/cache drain.
      // Keep Timeline open if that protected close is prevented or fails.
      event.preventDefault();
      session.mainWindow.close();
      return;
    }
    if (!timelineWindow.isDestroyed()) {
      state.lastBounds = timelineWindow.getBounds();
    }
  });
  timelineWindow.on('closed', () => {
    state.timelineWindow = null;
    state.clipExportReady = false;
    state.clipExportPending = false;
    unregisterAuxiliaryWindow(session, timelineWindow);
    sendVisibility(session, false);
  });
  timelineWindow.webContents.once('did-finish-load', () => {
    sendVisibility(session, true);
    if (!session.mainWindow.isDestroyed()) {
      session.mainWindow.webContents.send(TIMELINE_WINDOW_CHANNELS.command, {
        type: 'request-sync',
      } satisfies TimelineWindowCommand);
    }
  });
};

const deliverClipExportRequest = (state: TimelineSessionState): void => {
  const window = state.timelineWindow;
  if (
    !state.clipExportPending ||
    !state.clipExportReady ||
    !window ||
    window.isDestroyed() ||
    window.webContents.isDestroyed()
  )
    return;
  state.clipExportPending = false;
  window.webContents.send('menu-export-clips');
};

export const requestTimelineClipExport = async (
  owner: BrowserWindow,
): Promise<void> => {
  const session = getPackageSessionForWindow(owner);
  if (!session?.packagePath) return;
  const state = getState(session);
  // A closed/new Timeline must first mount its export listener and receive data.
  state.clipExportPending = true;
  await openTimelineWindow(session.mainWindow);
  deliverClipExportRequest(state);
};

const closeCompanion = (window: BrowserWindow | null): void => {
  if (!window || window.isDestroyed()) return;
  tearingDown.add(window);
  try {
    window.close();
  } finally {
    tearingDown.delete(window);
  }
};

export const registerTimelineWindowHandlers = (
  preparedAppQuit: () => boolean = () => false,
): void => {
  isPreparedAppQuit = preparedAppQuit;
  ipcMain.handle(
    TIMELINE_WINDOW_CHANNELS.openWindow,
    async (event, options: unknown) => {
      const session = getSenderSession(event.sender);
      if (!session || !isEventFromWindow(event, session.mainWindow)) {
        throw new Error('Invalid timeline window open sender');
      }
      if (options !== undefined && !isTimelineWindowOpenOptions(options))
        throw Error('Invalid timeline window open options');
      await openTimelineWindow(session.mainWindow, options?.activate ?? true);
    },
  );

  ipcMain.handle(TIMELINE_WINDOW_CHANNELS.closeWindow, (event) => {
    const session = getSenderSession(event.sender);
    const state = session ? getState(session) : null;
    if (
      !session ||
      !state ||
      (!isEventFromWindow(event, state.timelineWindow) &&
        !isEventFromWindow(event, session.mainWindow))
    ) {
      throw new Error('Invalid timeline window close sender');
    }
    if (isEventFromWindow(event, session.mainWindow)) {
      // The owner can unload the package and return to the launcher.
      closeCompanion(state.timelineWindow);
    } else {
      state.timelineWindow?.close();
    }
  });

  ipcMain.handle(TIMELINE_WINDOW_CHANNELS.isWindowOpen, (event) => {
    const session = getSenderSession(event.sender);
    const state = session ? getState(session) : null;
    if (
      !session ||
      !state ||
      (!isEventFromWindow(event, session.mainWindow) &&
        !isEventFromWindow(event, state.timelineWindow))
    ) {
      throw new Error('Invalid timeline window state sender');
    }
    return Boolean(state.timelineWindow && !state.timelineWindow.isDestroyed());
  });

  ipcMain.on(
    TIMELINE_WINDOW_CHANNELS.syncToWindow,
    (event, payload: unknown) => {
      const session = getSenderSession(event.sender);
      if (
        !session ||
        !isEventFromWindow(event, session.mainWindow) ||
        !isTimelineWindowSyncPayload(payload)
      ) {
        return;
      }
      const state = getState(session);
      if (!state.syncAdmission.accept(payload)) return;
      const timelineWindow = state.timelineWindow;
      if (timelineWindow && !timelineWindow.isDestroyed()) {
        timelineWindow.webContents.send(
          TIMELINE_WINDOW_CHANNELS.sync,
          payload satisfies TimelineWindowSyncPayload,
        );
      }
    },
  );

  ipcMain.on(
    TIMELINE_WINDOW_CHANNELS.clockToWindow,
    (event, payload: unknown) => {
      const session = getSenderSession(event.sender);
      if (
        !session ||
        !isEventFromWindow(event, session.mainWindow) ||
        !isTimelineWindowClockPayload(payload)
      ) {
        return;
      }
      const timelineWindow = getState(session).timelineWindow;
      if (timelineWindow && !timelineWindow.isDestroyed()) {
        timelineWindow.webContents.send(
          TIMELINE_WINDOW_CHANNELS.clock,
          payload satisfies TimelineWindowClockPayload,
        );
      }
    },
  );

  ipcMain.on(TIMELINE_WINDOW_CHANNELS.command, (event, command: unknown) => {
    const session = getSenderSession(event.sender);
    const timelineWindow = session ? getState(session).timelineWindow : null;
    if (
      !session ||
      !isEventFromWindow(event, timelineWindow) ||
      !isTimelineWindowCommand(command)
    ) {
      return;
    }
    if (
      (command.type === 'selection-change' ||
        command.type === 'delete-items') &&
      !getState(session).syncAdmission.owns(command.documentId)
    )
      return;
    if (command.type === 'clip-export-ready') {
      const state = getState(session);
      state.clipExportReady = command.ready;
      deliverClipExportRequest(state);
      return;
    }
    if (!session.mainWindow.isDestroyed()) {
      session.mainWindow.webContents.send(
        TIMELINE_WINDOW_CHANNELS.command,
        command,
      );
    }
  });
};
