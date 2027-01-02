import { EventEmitter } from 'node:events';
import type { IpcRenderer } from 'electron';
import { expect, it, vi } from 'vitest';
import { CODING_PANEL_WINDOW_CHANNELS as channels } from '../../../src/types/ipc/codingPanelWindow';
import { createCodingPanelWindowBridge } from './codingPanelWindowBridge';
import { createListenerStore } from './listenerStore';

it('receives valid native focus notifications only from main and preserves normal renderer commands', () => {
  const ipc = Object.assign(new EventEmitter(), { send: vi.fn() });
  const api = createCodingPanelWindowBridge(ipc as unknown as IpcRenderer, createListenerStore());
  const receive = vi.fn();
  const event = {
    type: 'writer-foreground',
    view: '11111111-2222-3333-4444-555555555555',
    active: true,
  } as const;
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  try {
    api.onCommand(receive);
    api.sendCommand(event);
    expect(ipc.send).not.toHaveBeenCalled();
    api.sendCommand({ type: 'request-sync' });
    expect(ipc.send).toHaveBeenCalledExactlyOnceWith(channels.command, { type: 'request-sync' });
    ipc.emit(channels.command, {}, { ...event, active: 'true' });
    expect(receive).not.toHaveBeenCalled();
    ipc.emit(channels.command, {}, event);
    expect(receive).toHaveBeenCalledExactlyOnceWith(event);
    ipc.emit(channels.command, {}, { ...event, active: false });
    expect(receive).toHaveBeenLastCalledWith({ ...event, active: false });
    api.offCommand(receive);
    expect(ipc.listenerCount(channels.command)).toBe(0);
  } finally {
    warn.mockRestore();
  }
});
