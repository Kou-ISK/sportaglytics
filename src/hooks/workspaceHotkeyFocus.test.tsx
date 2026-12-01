// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useGlobalHotkeys } from './useGlobalHotkeys';

afterEach(() => document.body.replaceChildren());

it.each([
  ['button', '<button>Export</button>', ' '],
  [
    'dialog action',
    '<div role="dialog"><button>Cancel</button></div>',
    'Backspace',
  ],
  [
    'open menu',
    '<div role="menu"><div role="menuitem">Edit</div></div>',
    'Backspace',
  ],
  ['slider', '<div role="slider" tabindex="0"></div>', 'ArrowRight'],
  [
    'select popup',
    '<div role="listbox"><div role="option">A</div></div>',
    'ArrowRight',
  ],
])('does not run a workspace shortcut over a focused %s', (_, html, key) => {
  const handler = vi.fn();
  const finish = vi.fn();
  const { unmount } = renderHook(() =>
    useGlobalHotkeys(
      [{ id: 'action', key: key === ' ' ? 'Space' : key, label: 'action' }],
      { action: handler },
      { action: finish },
    ),
  );
  document.body.innerHTML = html;
  const target = document.body.querySelectorAll<HTMLElement>('*');
  const focused = target[target.length - 1];
  focused.tabIndex = 0;
  focused.focus();
  for (const type of ['keydown', 'keyup']) {
    expect(
      focused.dispatchEvent(
        new KeyboardEvent(type, { key, bubbles: true, cancelable: true }),
      ),
    ).toBe(true);
  }
  expect(handler).not.toHaveBeenCalled();
  expect(finish).not.toHaveBeenCalled();
  unmount();
});
it('does not execute a shortcut handled locally or during IME composition', () => {
  const action = vi.fn();
  const { unmount } = renderHook(() =>
    useGlobalHotkeys([{ id: 'action', key: 'Enter', label: 'action' }], {
      action,
    }),
  );
  const el = document.createElement('div');
  document.body.append(el);
  el.addEventListener('keydown', (e) => e.preventDefault(), { once: true });
  el.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    }),
  );
  el.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      isComposing: true,
    }),
  );
  expect(action).not.toHaveBeenCalled();
  el.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
  );
  expect(action).toHaveBeenCalledTimes(1);
  unmount();
});

it('keeps Space playback available with a focused timeline instance after Tab navigation', () => {
  const play = vi.fn();
  const { unmount } = renderHook(() =>
    useGlobalHotkeys([{ id: 'play', key: 'Space', label: 'Play' }], { play }),
  );
  const item = document.createElement('div');
  item.setAttribute('role', 'button');
  item.dataset.timelineItemId = 'instance-1';
  item.tabIndex = 0;
  document.body.append(item);
  item.focus();
  item.dispatchEvent(
    new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }),
  );
  expect(play).toHaveBeenCalledOnce();
  unmount();
});
