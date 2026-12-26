import {
  getSessionCodingPanelWindow,
  getReportSender,
} from './codingPanelWindow';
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
  isTimelineFindMessage,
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
  findWindow: BrowserWindow | null;
  findDraft?: {
    documentId: string;
    draft: NonNullable<TimelineWindowSyncPayload['findDraft']>;
  };
  reportSubscribers: Map<number, BrowserWindow>;
  reportCleanup: Map<number, () => void>;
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
    findWindow: null,
    lastBounds: null,
    clipExportReady: false,
    clipExportPending: false,
    syncAdmission: createTimelineSyncAdmission(),
    reportSubscribers: new Map(),
    reportCleanup: new Map(),
  };
  states.set(session.id, next);
  session.mainWindow.once('closed', () => {
    if (next.findWindow && !next.findWindow.isDestroyed())
      next.findWindow.close();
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

export const openTimelineFind = async (
  owner: BrowserWindow | null,
): Promise<void> => {
  const session = owner && getPackageSessionForWindow(owner);
  if (!session?.packagePath) return;
  const state = getState(session);
  if (state.findWindow && !state.findWindow.isDestroyed()) {
    presentDocumentWindow(state.findWindow, true);
    return;
  }
  if (!state.timelineWindow)
    await openTimelineWindow(session.mainWindow, false);
  if (state.findWindow || session.mainWindow.isDestroyed()) return;
  const find = new BrowserWindow({
    show: false,
    title: 'Find',
    width: 760,
    height: 480,
    minWidth: 420,
    minHeight: 240,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  state.findWindow = find;
  registerAuxiliaryWindow(session, find);
  registerDocumentWindowTitle(
    find,
    'Find',
    getDocumentWindowPackageName(session.mainWindow),
  );
  applyWindowSecurity(find);
  find.once('ready-to-show', () => presentDocumentWindow(find, true));
  find.on('closed', () => {
    state.findWindow = null;
    unregisterAuxiliaryWindow(session, find);
  });
  await find.loadURL(getRendererUrl('/find'));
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
  ipcMain.handle(TIMELINE_WINDOW_CHANNELS.openFind, async (event) => {
    const session = getPackageSessionForSender(event.sender);
    if (!session) return;
    const state = getState(session);
    if (
      isEventFromWindow(event, session.mainWindow) ||
      isEventFromWindow(event, state.timelineWindow) ||
      isEventFromWindow(event, getSessionCodingPanelWindow(session))
    )
      await openTimelineFind(session.mainWindow);
  });
  ipcMain.on(TIMELINE_WINDOW_CHANNELS.findAction, (event, action: unknown) => {
    const session = getPackageSessionForSender(event.sender);
    if (!session || !isTimelineFindMessage(action)) return;
    const state = getState(session);
    if (
      !isEventFromWindow(event, state.findWindow) ||
      !state.syncAdmission.owns(action.documentId)
    )
      return;
    if (action.type === 'draft') {
      state.findDraft = { documentId: action.documentId, draft: action.draft };
      return;
    }
    if (!state.timelineWindow || state.timelineWindow.isDestroyed()) return;
    if (action.type !== 'select')
      presentDocumentWindow(state.timelineWindow, true);
    state.timelineWindow.webContents.send(
      TIMELINE_WINDOW_CHANNELS.findAction,
      action,
    );
  });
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
      if (payload.reportOnly) {
        const report =
          payload.reportView && state.reportSubscribers.get(payload.reportView);
        if (
          state.syncAdmission.owns(payload.documentId) &&
          report &&
          !report.isDestroyed()
        )
          report.webContents.send(TIMELINE_WINDOW_CHANNELS.sync, payload);
        return;
      }
      if (!state.syncAdmission.accept(payload)) return;
      if (state.findDraft?.documentId !== payload.documentId)
        delete state.findDraft;
      if (state.findWindow && !state.findWindow.isDestroyed())
        state.findWindow.webContents.send(
          TIMELINE_WINDOW_CHANNELS.sync,
          { ...payload, findDraft: state.findDraft?.draft },
        );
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
    if (!session || !isTimelineWindowCommand(command)) return;
    const state = getState(session);
    if (
      command.type === 'report-subscribe' ||
      command.type === 'report-count-queries' ||
      command.type === 'report-evidence' ||
      command.type === 'report-switch-source'
    ) {
      const sender = getReportSender(session, event);
      if (!sender || session.mainWindow.isDestroyed()) return;
      // The main process supplies the identity. Never trust a view number
      // or an initial recording destination supplied by a floating renderer.
      const { window, target } = sender;
      const reportView = window.id;
      const send = (input: TimelineWindowCommand) => {
        if (!session.mainWindow.isDestroyed())
          session.mainWindow.webContents.send(
            TIMELINE_WINDOW_CHANNELS.command,
            input,
          );
      };
      if (command.type === 'report-subscribe') {
        if (command.active) {
          if (!state.reportSubscribers.has(reportView)) {
            state.reportSubscribers.set(reportView, window);
            const closed = () => {
              state.reportCleanup.delete(reportView);
              if (state.reportSubscribers.delete(reportView))
                send({ type: 'report-subscribe', active: false, reportView });
            };
            window.once('closed', closed);
            state.reportCleanup.set(reportView, () =>
              window.removeListener('closed', closed),
            );
          }
        } else {
          state.reportSubscribers.delete(reportView);
          state.reportCleanup.get(reportView)?.();
          state.reportCleanup.delete(reportView);
        }
        send({
          type: 'report-subscribe',
          active: command.active,
          reportView,
          target,
        });
      } else if (
        state.reportSubscribers.get(reportView) === window &&
        command.documentId &&
        state.syncAdmission.owns(command.documentId)
      ) {
        send({ ...command, reportView });
      }
      return;
    }
    if (isEventFromWindow(event, state.findWindow)) {
      if (
        command.type !== 'request-sync' &&
        !(
          (command.type === 'add-to-playlist' ||
            command.type === 'review-instances') &&
          command.documentId &&
          state.syncAdmission.owns(command.documentId)
        )
      )
        return;
    } else if (!isEventFromWindow(event, state.timelineWindow)) return;
    if (command.type === 'open-matrix') {
      if (state.syncAdmission.owns(command.documentId) && !session.mainWindow.isDestroyed()) {
        session.mainWindow.webContents.send('menu-show-stats', 'matrix');
      }
      return;
    }
    if (
      (command.type === 'selection-change' ||
        command.type === 'strip-contents' ||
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
