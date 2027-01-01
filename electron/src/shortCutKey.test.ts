import { EventEmitter } from 'node:events';
import type { BrowserWindow } from 'electron';
import { beforeEach, expect, it, vi } from 'vitest';
import { registerShortcuts } from './shortCutKey';

const mocks = vi.hoisted(() => ({
  register: vi.fn<(key: string, handler: () => void) => boolean>(),
  unregister: vi.fn(),
  open: vi.fn(),
}));
vi.mock('electron', () => ({
  globalShortcut: { register: mocks.register, unregister: mocks.unregister },
}));
vi.mock('./playlistWindow', () => ({ createPlaylistWindow: mocks.open }));

const fallback = 'CmdOrCtrl+Shift+P';
const settings = [{ id: 'other', label: 'Local', key: 'X' }];
const makeOwner = () => {
  const owner = Object.assign(new EventEmitter(), { isDestroyed: () => false });
  const bind = (keys = settings) =>
    registerShortcuts(owner as unknown as BrowserWindow, keys);
  return { owner, bind, close: () => owner.emit('closed') };
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.register.mockReturnValue(true);
});

it('releases the key at the last actual close, including macOS without quit', () => {
  const first = makeOwner();
  const second = makeOwner();
  first.bind();
  first.bind();
  second.bind();
  expect(first.owner.listenerCount('closed')).toBe(1);
  expect(mocks.register).toHaveBeenCalledOnce();
  const press = mocks.register.mock.calls[0][1];
  first.owner.emit('close');
  press();
  expect(mocks.open).toHaveBeenLastCalledWith(undefined, first.owner);
  first.close();
  expect(mocks.unregister).not.toHaveBeenCalled();
  press();
  expect(mocks.open).toHaveBeenLastCalledWith(undefined, second.owner);
  second.close();
  expect(mocks.unregister.mock.calls).toEqual([[fallback]]);
  press();
  expect(mocks.open).toHaveBeenCalledTimes(2);
  const reopened = makeOwner();
  reopened.bind();
  press();
  expect(mocks.open).toHaveBeenCalledTimes(2);
  expect(mocks.register).toHaveBeenCalledTimes(2);
  reopened.close();
});

it('never releases an unavailable accelerator and can register on a later settings load', () => {
  const first = makeOwner();
  mocks.register.mockReturnValueOnce(false);
  first.bind();
  first.close();
  expect(mocks.unregister).not.toHaveBeenCalled();
  const next = makeOwner();
  next.bind();
  next.close();
  expect(mocks.unregister.mock.calls).toEqual([[fallback]]);
});

it('replaces only the owned accelerator and ignores stale presses when disabled', () => {
  const first = makeOwner();
  const key = { id: 'openPlaylist', label: 'Playlist', key: 'Alt+P' };
  first.bind();
  const initial = mocks.register.mock.calls[0][1];
  first.bind([key]);
  initial();
  expect(mocks.open).not.toHaveBeenCalled();
  const press = mocks.register.mock.calls[1][1];
  press();
  registerShortcuts(first.owner as unknown as BrowserWindow, [
    { ...key, disabled: true },
  ]);
  press();
  first.close();
  expect(mocks.open).toHaveBeenCalledOnce();
  expect(mocks.unregister.mock.calls).toEqual([[fallback], ['Alt+P']]);
});

it('disarms the callback even if the OS release fails, then retries on close', () => {
  const first = makeOwner();
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    first.bind();
    const press = mocks.register.mock.calls[0][1];
    mocks.unregister.mockImplementationOnce(() => {
      throw Error('not released');
    });
    first.bind([]);
    press();
    expect(mocks.open).not.toHaveBeenCalled();
    expect(mocks.register).toHaveBeenCalledOnce();
    first.close();
    expect(mocks.unregister.mock.calls).toEqual([[fallback], [fallback]]);
  } finally {
    warn.mockRestore();
  }
});
