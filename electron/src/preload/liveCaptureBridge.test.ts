import { EventEmitter } from 'node:events';
import type { IpcRenderer } from 'electron';
import { expect, it, vi } from 'vitest';
import { LIVE_CAPTURE_CHANNELS as channels } from '../../../src/types/ipc/liveCapture';
import { createLiveCaptureBridge } from './liveCaptureBridge';

const previewFixture = () => {
  const ipc = Object.assign(new EventEmitter(), {
    invoke: vi.fn().mockResolvedValue(true),
  });
  const api = createLiveCaptureBridge(ipc as unknown as IpcRenderer);
  const receive = vi.fn();
  const unsubscribe = api.onPreviewVisibility(receive);
  expect(ipc.invoke).toHaveBeenCalledExactlyOnceWith(
    channels.requestPreviewVisibility,
  );
  return { ipc, receive, unsubscribe };
};

it('does not replay a stale preview query after hide or accept malformed events', async () => {
  const { ipc, receive, unsubscribe } = previewFixture();
  ipc.emit(channels.previewVisibility, {}, false);
  ipc.emit(channels.previewVisibility, {}, 'true');
  await Promise.resolve();
  expect(receive).toHaveBeenCalledExactlyOnceWith(false);
  ipc.emit(channels.previewVisibility, {}, true);
  expect(receive).toHaveBeenLastCalledWith(true);
  unsubscribe();
  expect(ipc.listenerCount(channels.previewVisibility)).toBe(0);
});

it('initializes visible controls but ignores a disposed subscription', async () => {
  const previous = previewFixture();
  previous.unsubscribe();
  const current = previewFixture();
  await Promise.resolve();
  expect(previous.receive).not.toHaveBeenCalled();
  expect(current.receive).toHaveBeenCalledExactlyOnceWith(true);
  current.unsubscribe();
});

it('selects the compact clock on the existing capture request channel', async () => {
  const invoke = vi.fn().mockResolvedValue(null);
  const api = createLiveCaptureBridge({ invoke } as unknown as IpcRenderer);
  await api.getCodingClock?.();
  await api.getState();
  expect(invoke.mock.calls).toEqual([[channels.request, 'coding-clock'], [channels.request]]);
});
