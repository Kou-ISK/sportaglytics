// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useFrontTimelineFindShortcut } from './useFrontTimelineFindShortcut';
import { openFrontTimelineFind } from '../shared/appShell/appShellGateway';

vi.mock('../shared/appShell/appShellGateway', () => ({
  openFrontTimelineFind: vi.fn(),
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});
it.each(['MacIntel', 'Win32'])(
  'opens only for the active platform chord in a timeline context on %s',
  (platform) => {
    vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue(platform);
    const primary =
      platform === 'MacIntel' ? { metaKey: true } : { ctrlKey: true };
    const bubble = vi.fn();
    window.addEventListener('keydown', bubble);
    const press = (
      options: KeyboardEventInit = {},
      target: EventTarget = window,
    ) =>
      target.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'f',
          code: 'KeyF',
          bubbles: true,
          cancelable: true,
          ...primary,
          ...options,
        }),
      );
    const hook = renderHook(
      ({ enabled }) => useFrontTimelineFindShortcut(enabled),
      { initialProps: { enabled: true } },
    );
    try {
      const input = document.createElement('input');
      document.body.append(input);
      press({}, input);
      input.remove();
      const dialog = document.createElement('dialog');
      dialog.open = true;
      document.body.append(dialog);
      press();
      dialog.remove();
      const editor = document.createElement('span');
      editor.setAttribute('contenteditable', 'true');
      document.body.append(editor);
      press({}, editor);
      editor.remove();
      for (const changes of [
        { isComposing: true },
        { keyCode: 229 },
        { shiftKey: true },
        { altKey: true },
        { ctrlKey: true, metaKey: true },
      ])
        press(changes);
      expect(openFrontTimelineFind).not.toHaveBeenCalled();
      bubble.mockClear();
      expect(press()).toBe(false);
      expect(press({ repeat: true })).toBe(false);
      expect(openFrontTimelineFind).toHaveBeenCalledTimes(1);
      expect(bubble).not.toHaveBeenCalled();
      hook.rerender({ enabled: false });
      expect(press()).toBe(true);
      expect(bubble).toHaveBeenCalledOnce();
    } finally {
      window.removeEventListener('keydown', bubble);
      hook.unmount();
    }
  },
);
