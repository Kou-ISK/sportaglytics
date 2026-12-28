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
      try {
        // loadURL resolves at did-finish-load but also rejects on failure.
        // Waiting only on a success listener strands OS open requests.
        await Promise.race([interrupted, win.loadURL(url)]);
        if (win.isDestroyed() || contents.isDestroyed())
          throw new InitialDocumentError();
        stamp('loaded');
      } catch {
        stamp('rejected');
        throw new InitialDocumentError();
      } finally {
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
