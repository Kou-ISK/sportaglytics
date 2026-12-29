import { readerTransport } from './linkedLabelTransport';
import { getRendererUrl } from './rendererUrl';
import { BrowserWindow, ipcMain } from 'electron';
import * as path from 'path';
import type {
  CodingPanelWindowCommand,
  CodingPanelWindowSyncPayload,
} from '../../src/types/ipc/codingPanelWindow';
import {
  CODING_PANEL_WINDOW_CHANNELS,
  MAX_EXTRA_WRITERS,
  isWriterInput,
  isCodingPanelWindowCommand,
  isCodingPanelWindowSyncPayload,
} from '../../src/types/ipc/codingPanelWindow';
import {
  getValidatedEventSenderWindow,
  isEventFromWindow,
} from './ipc/windowSenderGuards';
import { applyWindowSecurity } from './windowSecurity';
import {
  createPackageSession,
  getPackageSessionForSender,
  getPackageSessionForWindow,
  registerAuxiliaryWindow,
  unregisterAuxiliaryWindow,
  type PackageSession,
} from './packageSessionRegistry';

interface LabelSlot {
  reader?: { window: BrowserWindow; token: string; batch?: string; transport: ReturnType<typeof readerTransport> };
  dismissed?: string;
}
type WriterSlot = LabelSlot & {
  documentId?: string;
  target?: string;
  window: BrowserWindow;
  view: string;
  transport: ReturnType<typeof readerTransport>;
};
interface CodingSessionState extends LabelSlot {
  codingPanelWindow: BrowserWindow | null;
  writers: Map<string, WriterSlot>;
  writerViews: Set<string>;
  dismissedWriters: Set<string>;
  waitingWriters: Map<string,CodingPanelWindowSyncPayload>;
  primaryDocument?: string;
}
const states = new Map<string, CodingSessionState>();
let defaultMainWindow: BrowserWindow | null = null;

const CODING_PANEL_HASH_URL = getRendererUrl('/coding-panel');

export const setCodingPanelMainWindowRef = (window: BrowserWindow): void => {
  defaultMainWindow = window;
  createPackageSession(window);
};

const resolveSession = (window?: BrowserWindow | null): PackageSession | null => {
  const target = window ?? defaultMainWindow;
  return target
    ? getPackageSessionForWindow(target) ?? createPackageSession(target)
    : null;
};
const resolveSenderSession = (sender: Electron.WebContents): PackageSession | null =>
  getPackageSessionForSender(sender) ?? resolveSession(BrowserWindow.fromWebContents(sender));
const getState = (session: PackageSession): CodingSessionState => {
  const current = states.get(session.id);
  if (current) return current;
  const next: CodingSessionState = {
    codingPanelWindow:null, writers:new Map(),writerViews:new Set(),
    dismissedWriters:new Set(), waitingWriters:new Map(),
  };
  states.set(session.id, next);
  return next;
};

function createPanel(session: PackageSession, title: string): BrowserWindow {
  const panel = new BrowserWindow({
    width: 520, height: 760, minWidth: 360, minHeight: 420, title,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true,
    },
  });
  registerAuxiliaryWindow(session, panel);
  applyWindowSecurity(panel);
  void panel.loadURL(CODING_PANEL_HASH_URL);
  return panel;
}

function releaseReader(state:LabelSlot):void {
  const previous=state.reader;
  state.reader=undefined;
  previous?.transport.release();
  if(previous && !previous.window.isDestroyed())previous.window.close();
}

function syncReader(session: PackageSession, payload: CodingPanelWindowSyncPayload, state:LabelSlot=getState(session)): void {
  const view=payload.writerView;
  const token = payload.linkedLabels?.token;
  if (state.reader && state.reader.token !== token) {
    releaseReader(state);
  }
  if (!token || token === state.dismissed) return;
  if (!state.reader) {
    const window = createPanel(session, '連動ラベル');
    const transport = readerTransport(command => sendCodingPanelCommand(session, command));
    state.reader = { window, token, transport };
    window.on('blur', transport.release);
    window.on('closed', () => {
      transport.release();
      if (state.reader?.window === window) {
        state.dismissed = token;
        state.reader = undefined;
        const input={type:'close-linked-labels' as const,token};
        sendCodingPanelCommand(session, view?{type:'writer-reader',view,input}:input);
      }
      unregisterAuxiliaryWindow(session, window);
    });
  }
  state.reader.batch = payload.linkedLabels?.batch ?? payload.activeCodeBatch;
  const window = state.reader.window;
  if (!window.isDestroyed())
    window.webContents.send(CODING_PANEL_WINDOW_CHANNELS.sync, { ...payload, linkedView: true });
}

// The package owns all recording state machines and the only timeline writer.
// Never promote auxiliary windows to the primary panel's IPC authority.
function deliverWriter(session: PackageSession, state: CodingSessionState, payload: CodingPanelWindowSyncPayload): void {
  const view = payload.writerView;
  if (!view || state.dismissedWriters.has(view)) return;
  // The child can publish its initial view before its parent's effect.
  if (!state.writerViews.has(view)) {
    if (state.waitingWriters.has(view) || state.waitingWriters.size < MAX_EXTRA_WRITERS)
      state.waitingWriters.set(view, payload);
    return;
  }
  let slot = state.writers.get(view);
  if (!slot) {
    const window = createPanel(session, '追加の記録窓');
    const transport = readerTransport(command => sendCodingPanelCommand(session, command));
    slot = {window, view, transport};
    state.writers.set(view,slot);
    // Report takes focus when the user clicks a command. Remember the
    // preceding input window in this package, never a renderer claim.
    const foreground = (active: boolean) => {
      if (state.writers.get(view)?.window === window)
        sendCodingPanelCommand(session, {type:'writer-foreground',view,active});
    };
    window.on('focus', () => foreground(true));
    window.on('minimize', () => foreground(false));
    window.on('hide', () => foreground(false));
    if (window.isFocused()) foreground(true);
    window.on('blur', transport.release);
    window.on('closed', () => {
      transport.release();
      const active = state.writers.get(view);
      if (active?.window === window) {
        releaseReader(active);
        state.dismissedWriters.add(view);
        state.writers.delete(view);
        sendCodingPanelCommand(session, {type:'writer-closed', view});
      }
      unregisterAuxiliaryWindow(session, window);
    });
  }
  if (!slot.window.isDestroyed()){
    slot.documentId = payload.codeWindowDocumentId;
    slot.target = payload.recordingTarget?.name;
    syncReader(session,payload,slot);
    slot.window.webContents.send(CODING_PANEL_WINDOW_CHANNELS.sync, payload);
  }
}

function syncWriters(session: PackageSession, payload: CodingPanelWindowSyncPayload): void {
  const state = getState(session);
  if (payload.writerView) return deliverWriter(session, state, payload);
  state.primaryDocument = payload.codeWindowDocumentId;
  state.writerViews = new Set(payload.writers?.filter(w=>!w.hidden).map(w=>w.view));
  for (const [view,previous] of state.writers) {
    if(state.writerViews.has(view)) continue;
    state.writers.delete(view);
    releaseReader(previous);
    previous.transport.release();
    if (!previous.window.isDestroyed()) previous.window.close();
  }
  for (const view of state.dismissedWriters) {
    if (!state.writerViews.has(view)) state.dismissedWriters.delete(view);
  }
  for (const [view,waiting] of state.waitingWriters) {
    if (state.writerViews.has(view)) deliverWriter(session, state, waiting);
  }
  state.waitingWriters.clear();
}

const focusOrCreate = (mainWindow?: BrowserWindow | null): BrowserWindow | null => {
  const session = resolveSession(mainWindow);
  if (!session) return null;
  const state = getState(session);
  if (state.codingPanelWindow && !state.codingPanelWindow.isDestroyed()) {
    if (state.codingPanelWindow.isMinimized()) state.codingPanelWindow.restore();
    if (!state.codingPanelWindow.isVisible()) state.codingPanelWindow.show();
    state.codingPanelWindow.focus();
    return state.codingPanelWindow;
  }

  const codingPanelWindow = createPanel(session, 'コードパネル');
  state.codingPanelWindow = codingPanelWindow;

  codingPanelWindow.on('closed', () => {
    if (state.codingPanelWindow === codingPanelWindow) {
      state.codingPanelWindow = null;
      state.reader?.transport.release();
      if (state.reader && !state.reader.window.isDestroyed()) state.reader.window.close();
      sendCodingPanelCommand(session, { type: 'end-label-navigation' });
    }
    unregisterAuxiliaryWindow(session, codingPanelWindow);
  });

  return codingPanelWindow;
};

export const openCodingPanelWindow = async (
  mainWindow?: BrowserWindow | null,
): Promise<void> => {
  const window = focusOrCreate(mainWindow);
  if (!window) return;
  if (window.webContents.isLoading()) {
    await new Promise<void>((resolve) => {
      window.webContents.once('did-finish-load', () => resolve());
    });
  }
};

export const closeCodingPanelWindow = (mainWindow?: BrowserWindow | null): void => {
  if (mainWindow) {
    const session = resolveSession(mainWindow);
    if (session) getState(session).codingPanelWindow?.close();
    return;
  }
  for (const state of states.values()) {
    if (state.codingPanelWindow && !state.codingPanelWindow.isDestroyed()) state.codingPanelWindow.close();
  }
};

export const isCodingPanelWindowOpen = (mainWindow?: BrowserWindow | null): boolean => {
  if (mainWindow) {
    const session = resolveSession(mainWindow);
    const window = session ? getState(session).codingPanelWindow : null;
    return Boolean(window && !window.isDestroyed());
  }
  return [...states.values()].some(({ codingPanelWindow }) => codingPanelWindow && !codingPanelWindow.isDestroyed());
};

export const getSessionCodingPanelWindow = (session: PackageSession): BrowserWindow | null =>
  states.get(session.id)?.codingPanelWindow ?? null;

// Only primary and recording views may subscribe to their package's Report.
// A linked-label reader is deliberately absent even though it shares a route.
export function getReportSender(session:PackageSession,event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) {
  const state=states.get(session.id);
  if(!state)return;
  if(state.codingPanelWindow && isEventFromWindow(event,state.codingPanelWindow))
    return {window:state.codingPanelWindow,target:undefined,documentId:state.primaryDocument};
  for(const writer of state.writers.values()){
    if(isEventFromWindow(event,writer.window))return {window:writer.window,target:writer.target,documentId:writer.documentId};
  }
}

export const sendCodingPanelSync = (
  payload: CodingPanelWindowSyncPayload,
  mainWindow?: BrowserWindow | null,
): void => {
  const session = resolveSession(mainWindow);
  if (session) syncWriters(session, payload);
  if (payload.writerView) return;
  const codingPanelWindow = session ? getState(session).codingPanelWindow : null;
  if (session && codingPanelWindow && !codingPanelWindow.isDestroyed()) {
    syncReader(session, payload);
    codingPanelWindow.webContents.send(
      CODING_PANEL_WINDOW_CHANNELS.sync,
      payload,
    );
  }
};

const sendCodingPanelCommand = (
  session: PackageSession,
  command: CodingPanelWindowCommand,
): void => {
  if (!session.mainWindow.isDestroyed()) {
    if (command.type === 'open-label-report') {
      session.mainWindow.webContents.send('menu-show-stats', 'report');
      return;
    }
    session.mainWindow.webContents.send(CODING_PANEL_WINDOW_CHANNELS.command, command);
  }
};

export const registerCodingPanelWindowHandlers = (): void => {
  ipcMain.handle(CODING_PANEL_WINDOW_CHANNELS.openWindow, async (event) => {
    const senderWindow = getValidatedEventSenderWindow(event);
    const session = senderWindow ? resolveSession(senderWindow) : null;
    if (!senderWindow || !session) {
      throw new Error('Invalid coding panel open sender');
    }
    await openCodingPanelWindow(session.mainWindow);
  });

  ipcMain.handle(CODING_PANEL_WINDOW_CHANNELS.closeWindow, (event) => {
    const senderWindow = getValidatedEventSenderWindow(event);
    if (!senderWindow) {
      throw new Error('Invalid coding panel close sender');
    }

    const session = resolveSession(senderWindow);
    const state = session ? getState(session) : null;
    if (!session || !state) throw new Error('Invalid coding panel close sender');
    if (senderWindow === state.codingPanelWindow) {
      senderWindow.close();
      return;
    }
    if (senderWindow !== session.mainWindow) throw new Error('Invalid coding panel close sender');
    state.codingPanelWindow?.close();
  });

  ipcMain.handle(CODING_PANEL_WINDOW_CHANNELS.isWindowOpen, (event) => {
    const senderWindow = getValidatedEventSenderWindow(event);
    const session = senderWindow ? resolveSession(senderWindow) : null;
    if (!senderWindow || !session) {
      throw new Error('Invalid coding panel state sender');
    }
    const state = getState(session);
    if (senderWindow !== session.mainWindow && senderWindow !== state.codingPanelWindow) {
      throw new Error('Invalid coding panel state sender');
    }
    return Boolean(state.codingPanelWindow && !state.codingPanelWindow.isDestroyed());
  });

  ipcMain.on(
    CODING_PANEL_WINDOW_CHANNELS.syncToWindow,
    (event, payload: unknown) => {
      const session = resolveSenderSession(event.sender);
      if (!session || !isEventFromWindow(event, session.mainWindow) ||
          !isCodingPanelWindowSyncPayload(payload) || payload.linkedView) {
        return;
      }
      sendCodingPanelSync(payload, session.mainWindow);
    },
  );

  ipcMain.on(
    CODING_PANEL_WINDOW_CHANNELS.command,
    (event, command: unknown) => {
      const session = resolveSenderSession(event.sender);
      if (!session || !isCodingPanelWindowCommand(command)) return;
      const { reader, codingPanelWindow, writers, primaryDocument } = getState(session);
      if (command.type === 'writer-foreground' || command.type === 'writer-input' || command.type === 'writer-closed' || command.type==='writer-reader') return;
      for (const writer of writers.values()) {
        if(writer.reader && isEventFromWindow(event,writer.reader.window)){
          if(command.type==='request-sync' || (command.type==='linked-label' &&
            writer.reader.token===command.token && writer.reader.batch===command.batch)){
            sendCodingPanelCommand(session,{type:'writer-reader',view:writer.view,input:command});
          }else writer.reader.transport.forward(command);
          return;
        }
        if (isEventFromWindow(event, writer.window)) {
          if (isWriterInput(command))
            sendCodingPanelCommand(session, {type:'writer-input', view:writer.view, input:command});
          else writer.transport.forward(command);
          return;
        }
      }
      if (reader && isEventFromWindow(event, reader.window)) {
        const label = command.type === 'linked-label' && reader.token === command.token &&
          reader.batch === command.batch;
        if (!codingPanelWindow) return;
        if (label || command.type === 'request-sync') sendCodingPanelCommand(session, command);
        else reader.transport.forward(command);
        return;
      }
      if (!isEventFromWindow(event, codingPanelWindow) || command.type === 'linked-label' ||
          command.type === 'close-linked-labels') return;
      const writer = command.type === 'open-writer' && command.resume && command.documentId === primaryDocument
        ? writers.get(command.resume) : undefined;
      if (writer && !writer.window.isDestroyed()) {
        if (writer.window.isMinimized()) writer.window.restore();
        writer.window.show();
        writer.window.focus();
        return;
      }
      sendCodingPanelCommand(session, command);
    },
  );
};
