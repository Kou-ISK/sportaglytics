import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import type { BrowserWindow } from 'electron';
import {
  registerDocumentWindowTitle,
  getDocumentWindowPackageName,
  setDocumentWindowPackageName,
  presentDocumentWindow,
} from './documentWindowPresentation';
const fixture = (): {
  window: BrowserWindow;
  emitter: EventEmitter;
  setTitle: ReturnType<typeof vi.fn>;
} => {
  const emitter = new EventEmitter();
  const setTitle = vi.fn();
  // Only the Electron methods exercised by the presentation adapter are modeled.
  const window = Object.assign(emitter, {
    setTitle,
    isDestroyed: () => false,
    isMinimized: () => false,
    showInactive: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    restore: vi.fn(),
  }) as unknown as BrowserWindow;
  return { window, emitter, setTitle };
};
describe('document window role titles', () => {
  it('shows only the selected package name in both native titles through HTML reloads', () => {
    const main = fixture();
    const timeline = fixture();
    registerDocumentWindowTitle(main.window, '再生画面');
    setDocumentWindowPackageName(main.window, 'Synthetic package');
    registerDocumentWindowTitle(
      timeline.window,
      'タイムライン',
      getDocumentWindowPackageName(main.window),
    );
    const event = { preventDefault: vi.fn() };
    for (const target of [main, timeline])
      target.emitter.emit('page-title-updated', event, 'SporTagLytics');
    expect(event.preventDefault).toHaveBeenCalledTimes(2);
    for (const target of [main, timeline])
      expect(target.setTitle).toHaveBeenLastCalledWith('Synthetic package');
    setDocumentWindowPackageName(main.window, null);
    expect(main.setTitle).toHaveBeenLastCalledWith('再生画面 — SporTagLytics');
    expect(timeline.setTitle).toHaveBeenLastCalledWith('Synthetic package');
  });
  it('does not rename unrelated windows or change focus', () => {
    const plain = fixture();
    setDocumentWindowPackageName(plain.window, 'Playlist document');
    expect(plain.setTitle).not.toHaveBeenCalled();
    expect(plain.window.focus).not.toHaveBeenCalled();
  });
  it('ignores stale presentation after a window has been destroyed', () => {
    const { window, setTitle } = fixture();
    vi.spyOn(window, 'isDestroyed').mockReturnValue(true);
    presentDocumentWindow(window, true);
    setDocumentWindowPackageName(window, 'late');
    expect(setTitle).not.toHaveBeenCalled();
    expect(window.show).not.toHaveBeenCalled();
    expect(window.focus).not.toHaveBeenCalled();
  });
});
