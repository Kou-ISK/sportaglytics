import { EventEmitter } from 'node:events';
import type { BrowserWindow } from 'electron';
import { describe, it, expect, vi } from 'vitest';
import {
  initialDocument,
  InitialDocumentError,
  startupWindow,
} from './initialDocument';
import { createExternalOpenQueue } from './packageOpenQueue';

function fixture(loadURL: () => Promise<void>) {
  const contents = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    getURL: () => 'file:///synthetic/index.html',
  });
  const win = {
    webContents: contents,
    loadURL: vi.fn(loadURL),
    isDestroyed: () => false,
  };
  const doc = initialDocument(win as unknown as BrowserWindow);
  const stages = Reflect.get(win, Symbol.for('sportaglytics.initialDocument'));
  return { win, contents, doc, stages };
}

describe('the initial local document', () => {
  it('keeps bridge, navigation, DOM and final load separate and bound to one window', async () => {
    let finish!: () => void;
    const first = fixture(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const other = fixture(async () => {});
    const loaded = first.doc.load('file:///synthetic/index.html');
    first.contents.emit('did-navigate', {}, 'private');
    first.doc.bridge();
    first.contents.emit('dom-ready');
    expect(first.stages).toEqual({
      start: 0,
      commit: expect.any(Number),
      bridge: expect.any(Number),
      dom: expect.any(Number),
    });
    expect(other.stages).toEqual({});
    finish();
    await loaded;
    expect(first.win.loadURL).toHaveBeenCalledTimes(1);
    expect(first.stages.loaded).toEqual(expect.any(Number));
    expect(first.contents.eventNames()).toEqual([]);
  });

  it.each(['destroyed', 'render-process-gone', 'reject', 'throw'])(
    'settles Finder delivery on %s before did-finish-load',
    async (reason) => {
      const error = Error('private');
      const { doc, contents, win, stages } = fixture(() => {
        if (reason === 'throw') throw error;
        if (reason === 'reject') return Promise.reject(error);
        return new Promise<void>(() => {});
      });
      const opening = doc.load('file:///synthetic/index.html');
      const deliver = vi.fn(),
        onError = vi.fn();
      const queue = createExternalOpenQueue({
        route: async (name) => {
          await opening;
          deliver(name);
        },
        onError,
      });
      queue.enqueue('one.stcw');
      queue.enqueue('two.stpkg');
      const done = queue.drain();
      contents.emit('preload-error', {}, 'private', error);
      contents.emit(reason);
      await done;
      expect(win.loadURL).toHaveBeenCalledTimes(1);
      expect(deliver).not.toHaveBeenCalled();
      expect(onError.mock.calls.map(([name]) => name)).toEqual([
        'one.stcw',
        'two.stpkg',
      ]);
      expect(onError.mock.calls[0][1]).toBeInstanceOf(InitialDocumentError);
      expect(stages.rejected).toEqual(expect.any(Number));
      expect(stages.loaded).toBeUndefined();
      expect(JSON.stringify(stages)).not.toContain('private');
      expect(contents.eventNames()).toEqual([]);
    },
  );
});

describe('activation during the first document', () => {
  it('keeps only one activation during a close and never waits on the Finder queue', async () => {
    const first = Promise.withResolvers<BrowserWindow>();
    const second = Promise.withResolvers<BrowserWindow>();
    const drain = Promise.withResolvers<void>();
    const create = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const failed = vi.fn();
    const launcher = startupWindow({
      create,
      empty: () => true,
      drain: () => drain.promise,
      onFailure: failed,
    });
    const startup = launcher.open();
    launcher.activate();
    launcher.activate();
    expect(create).toHaveBeenCalledTimes(1);
    first.reject(new InitialDocumentError());
    await startup;
    expect(failed).toHaveBeenCalledOnce();
    expect(launcher.current()).toBe(second.promise);
    expect(create).toHaveBeenCalledTimes(2);
    second.resolve({} as BrowserWindow);
    await second.promise;
    drain.resolve();
  });

  it('an old drain cannot erase a new opening, and existing windows do not duplicate', async () => {
    let empty = false;
    const firstDrain = Promise.withResolvers<void>();
    const next = Promise.withResolvers<BrowserWindow>();
    const create = vi
      .fn()
      .mockResolvedValueOnce({})
      .mockReturnValueOnce(next.promise);
    const launcher = startupWindow({
      create,
      empty: () => empty,
      drain: () => firstDrain.promise,
      onFailure: vi.fn(),
    });
    await launcher.open();
    launcher.activate();
    expect(create).toHaveBeenCalledTimes(1);
    empty = true;
    launcher.activate();
    expect(create).toHaveBeenCalledTimes(2);
    firstDrain.resolve();
    await firstDrain.promise;
    expect(launcher.current()).toBe(next.promise);
    next.resolve({} as BrowserWindow);
    await next.promise;
  });
});

describe('reload after commit before the first load completes', () => {
  const url = 'file:///synthetic/index.html';
  function launch(
    target = url,
    code = 'ERR_ABORTED',
    main = true,
    same = false,
    initialCommit = true,
    rejectedUrl = target,
  ) {
    const first = Promise.withResolvers<void>();
    const { contents, win, doc, stages } = fixture(() => first.promise);
    const start = (value: string, isMainFrame = true, isSameDocument = false) =>
      contents.emit('did-start-navigation', {
        url: value,
        isMainFrame,
        isSameDocument,
      });
    const ready = doc.load(url);
    start(url);
    if (initialCommit) {
      contents.emit('did-navigate', {}, url);
      doc.bridge();
    }
    start(target, main, same);
    first.reject(
      Object.assign(new Error('private'), { code, url: rejectedUrl }),
    );
    return { contents, win, stages, ready, start };
  }
  it('holds the Finder queue until this exact reload finishes, including under subframe activity', async () => {
    const { contents, win, stages, ready } = launch();
    const delivered = vi.fn(),
      onError = vi.fn();
    const queue = createExternalOpenQueue({
      route: async (name) => {
        await ready;
        delivered(name);
      },
      onError,
    });
    queue.enqueue('synthetic.stcw');
    const done = queue.drain();
    await new Promise((resolve) => setImmediate(resolve));
    contents.emit('did-fail-load', {}, -3, 'ERR_ABORTED', url, true);
    contents.emit('did-finish-load'); // stale finish before the new commit
    contents.emit('did-fail-load', {}, -2, 'private', 'private', false);
    contents.emit('did-navigate', {}, url);
    await new Promise((resolve) => setImmediate(resolve));
    expect(delivered).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    contents.emit('did-finish-load');
    contents.emit('did-stop-loading');
    await done;
    expect(delivered).toHaveBeenCalledExactlyOnceWith('synthetic.stcw');
    expect(win.loadURL).toHaveBeenCalledTimes(1);
    expect(stages.loaded).toEqual(expect.any(Number));
    expect(stages.rejected).toBeUndefined();
    expect(contents.eventNames()).toEqual([]);
  });
  it('requires a matching security veto and the original page finish before delivering', async () => {
    const foreign = 'file:///synthetic/other.html';
    const { contents, ready, win, start } = launch(foreign);
    const done = vi.fn();
    const completion = ready.then(done);
    await new Promise((resolve) => setImmediate(resolve));
    contents.emit('will-navigate', { defaultPrevented: true }, foreign);
    start('https://example.invalid/');
    contents.emit(
      'will-navigate',
      { defaultPrevented: true },
      'https://example.invalid/',
    );
    expect(done).not.toHaveBeenCalled();
    contents.emit('did-finish-load');
    contents.emit('did-stop-loading');
    await completion;
    expect(done).toHaveBeenCalledOnce();
    expect(win.loadURL).toHaveBeenCalledOnce();
    expect(contents.eventNames()).toEqual([]);
  });
  it.each([
    'allowed',
    'different-target',
    'wrong-page',
    'new-commit',
    'stopped',
  ])(
    'rejects navigation without an intact, completed original (%s)',
    async (reason) => {
      const foreign = 'file:///synthetic/other.html';
      const { contents, ready } = launch(foreign);
      contents.emit(
        'will-navigate',
        { defaultPrevented: reason !== 'allowed' },
        reason === 'different-target' ? url : foreign,
      );
      if (reason === 'wrong-page') contents.getURL = () => foreign;
      if (reason === 'new-commit') contents.emit('did-navigate', {}, foreign);
      if (reason !== 'stopped') contents.emit('did-finish-load');
      contents.emit('did-stop-loading');
      await expect(ready).rejects.toBeInstanceOf(InitialDocumentError);
      expect(contents.eventNames()).toEqual([]);
    },
  );
  it.each([
    'elsewhere',
    'no-commit',
    'wrong-abort-url',
    'late-abort',
    'abort-without-finish',
    'early',
    'other-error-url',
    'rejected',
    'gone',
    'closed',
    'error-page',
    'stopped',
    'subframe',
    'in-place',
    'redirect',
  ])(
    'does not accept an unrelated or failed navigation (%s)',
    async (reason) => {
      const { contents, ready, stages, start } = launch(
        reason === 'elsewhere' ? url + '?other' : url,
        reason === 'rejected' ? 'ERR_FAILED' : 'ERR_ABORTED',
        reason !== 'subframe',
        reason === 'in-place',
        reason !== 'early',
        reason === 'other-error-url' ? url + '?unrelated' : undefined,
      );
      if (reason === 'gone') contents.emit('render-process-gone');
      if (reason === 'closed') contents.emit('destroyed');
      if (reason === 'error-page')
        contents.emit('did-fail-load', {}, -2, 'private', url, true);
      if (reason === 'redirect') start('file:///synthetic/other.html');
      if (reason === 'wrong-abort-url' || reason === 'abort-without-finish')
        contents.emit(
          'did-fail-load',
          {},
          -3,
          'ERR_ABORTED',
          reason === 'wrong-abort-url' ? url + '?other' : url,
          true,
        );
      if (reason === 'late-abort') {
        contents.emit('did-navigate', {}, url);
        contents.emit('did-fail-load', {}, -3, 'ERR_ABORTED', url, true);
      }
      if (reason !== 'no-commit' && reason !== 'abort-without-finish')
        contents.emit('did-navigate', {}, url);
      if (reason !== 'stopped') contents.emit('did-finish-load');
      contents.emit('did-stop-loading');
      await expect(ready).rejects.toBeInstanceOf(InitialDocumentError);
      expect(stages.loaded).toBeUndefined();
      expect(contents.eventNames()).toEqual([]);
    },
  );
});
