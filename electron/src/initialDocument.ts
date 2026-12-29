import type { BrowserWindow } from 'electron';

// Only the first local document of this BrowserWindow. This record stays in
// Main, belongs to the window and contains no URL, identifiers or error text.
const key = Symbol.for('sportaglytics.initialDocument');
type Stage =
  | 'start'
  | 'commit'
  | 'bridge'
  | 'dom'
  | 'loaded'
  | 'rejected'
  | 'preloadError'
  | 'gone';
type Trace = Partial<Record<Stage, number>>;

export class InitialDocumentError extends Error {
  constructor() {
    super('Could not load the initial document');
  }
}

// Electron 43 rejects the outstanding loadURL with ERR_ABORTED on the
// next main-frame navigation, including a user reload of the committed
// page. Follow only that same document in this WebContents. Never issue a
// second navigation ourselves or deliver Finder requests to an error page.
function followInitialNavigation(
  contents: BrowserWindow['webContents'],
  url: string,
) {
  let committed = false;
  let interruptedBy: string | undefined;
  let awaitingGuard: string | undefined;
  let replacing = false;
  let failed = false;
  let finish!: () => void;
  const settled = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const fail = () => {
    failed = true;
    finish();
  };
  const navigate = (
    event: Electron.WebContentsDidStartNavigationEventParams,
  ) => {
    if (!event.isMainFrame || event.isSameDocument) return;
    // Electron rejects loadURL at did-start-navigation, even BEFORE the
    // existing will-navigate handler can veto a renderer navigation.
    if (awaitingGuard !== undefined) return fail();
    if (committed) interruptedBy ??= event.url;
    if (event.url !== url) {
      if (!committed) return fail();
      awaitingGuard = event.url;
      return;
    }
    if (committed) replacing = true;
    committed = false;
  };
  const guard = (event: Electron.Event, target: string) => {
    if (awaitingGuard === undefined) return;
    // Observe the earlier windowSecurity decision, never make one here.
    if (target !== awaitingGuard || !event.defaultPrevented) return fail();
    awaitingGuard = undefined;
  };
  const commit = (_: unknown, actual: string) => {
    if (actual !== url || awaitingGuard !== undefined) return fail();
    committed = true;
  };
  const failure = (
    _: unknown,
    code: number,
    _message: string,
    failedURL: string,
    main: boolean,
  ) => {
    if (!main) return;
    // In Electron 43 a reload can also report the outgoing document's
    // ERR_ABORTED *after* the new navigation started. It never proves
    // success: require the new commit + finish, and fail on stop without
    // both, or any error after that commit.
    if (replacing && !committed && code === -3 && failedURL === url) return;
    fail();
  };
  const stop = () => {
    if (interruptedBy !== undefined && !completed) fail();
  };
  let completed = false;
  const loaded = () => {
    if (
      interruptedBy !== undefined &&
      committed &&
      awaitingGuard === undefined
    ) {
      completed = true;
      finish();
    }
  };
  contents.on('did-start-navigation', navigate);
  contents.on('will-navigate', guard);
  contents.on('did-navigate', commit);
  contents.on('did-fail-load', failure);
  contents.on('did-finish-load', loaded);
  contents.on('did-stop-loading', stop);
  return {
    async afterAbort(error: unknown) {
      if (
        interruptedBy === undefined ||
        failed ||
        !(error instanceof Error) ||
        Reflect.get(error, 'code') !== 'ERR_ABORTED' ||
        Reflect.get(error, 'url') !== interruptedBy
      )
        throw new InitialDocumentError();
      await settled;
      if (
        failed ||
        !completed ||
        !committed ||
        awaitingGuard !== undefined ||
        contents.getURL() !== url
      )
        throw new InitialDocumentError();
    },
    dispose() {
      contents.removeListener('did-start-navigation', navigate);
      contents.removeListener('will-navigate', guard);
      contents.removeListener('did-navigate', commit);
      contents.removeListener('did-fail-load', failure);
      contents.removeListener('did-finish-load', loaded);
      contents.removeListener('did-stop-loading', stop);
    },
  };
}

export function initialDocument(win: BrowserWindow) {
  const contents = win.webContents;
  const trace: Trace = {};
  Object.defineProperty(win, key, { value: trace });
  let start: number | undefined;
  const stamp = (stage: Stage) => {
    if (start !== undefined)
      trace[stage] ??= Math.round(performance.now() - start);
  };
  const commit = () => stamp('commit');
  const dom = () => stamp('dom');
  const preloadError = () => stamp('preloadError');
  return {
    // Only called by the existing sender-checked preload:ready handler.
    bridge: () => stamp('bridge'),
    async load(url: string): Promise<void> {
      start = performance.now();
      stamp('start');
      contents.once('did-navigate', commit);
      contents.once('dom-ready', dom);
      contents.once('preload-error', preloadError);
      let stopped!: () => void;
      const interrupted = new Promise<never>((_, reject) => {
        stopped = () => {
          stamp('gone');
          reject(new InitialDocumentError());
        };
      });
      contents.once('destroyed', stopped);
      contents.once('render-process-gone', stopped);
      const reload = followInitialNavigation(contents, url);
      try {
        // loadURL resolves at did-finish-load but also rejects on failure.
        // Waiting only on a success listener strands OS open requests.
        await Promise.race([
          interrupted,
          win.loadURL(url).catch(reload.afterAbort),
        ]);
        if (win.isDestroyed() || contents.isDestroyed())
          throw new InitialDocumentError();
        stamp('loaded');
      } catch {
        stamp('rejected');
        throw new InitialDocumentError();
      } finally {
        reload.dispose();
        contents.removeListener('did-navigate', commit);
        contents.removeListener('dom-ready', dom);
        contents.removeListener('preload-error', preloadError);
        contents.removeListener('destroyed', stopped);
        contents.removeListener('render-process-gone', stopped);
      }
    },
  };
}

// OS activation can arrive while the last window is closing, even when a
// slow Finder request is draining. Do not make activation wait for that I/O.
export function startupWindow({
  create,
  empty,
  drain,
  onFailure,
}: {
  create: () => Promise<BrowserWindow>;
  empty: () => boolean;
  drain: () => Promise<void>;
  onFailure: () => void;
}) {
  let opening: Promise<BrowserWindow> | undefined;
  let busy = false;
  let requested = false;

  const open = async () => {
    busy = true;
    try {
      opening = create();
      await opening;
    } catch {
      onFailure();
    } finally {
      busy = false;
      const again = requested;
      requested = false;
      if (again && empty()) {
        void open();
      } else {
        const attempt = opening;
        void drain().finally(() => {
          if (opening === attempt) opening = undefined;
        });
      }
    }
  };
  return {
    open,
    activate: () => {
      if (!empty()) return;
      if (busy) requested = true;
      else void open();
    },
    current: () => opening,
  };
}
