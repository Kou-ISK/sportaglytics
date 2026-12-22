// @vitest-environment jsdom

import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HotkeyConfig } from '../types/settings/coreTypes';
import { useHeldPlayback } from '../shared/hooks/useHeldPlayback';
import { chordId } from '../types/settings/recordingKeyIdentity';
import { useGlobalHotkeys } from './useGlobalHotkeys';

afterEach(cleanup);

const playPauseHotkey: HotkeyConfig = {
  id: 'play-pause',
  label: '再生/停止',
  key: 'Space',
};

describe('useGlobalHotkeys', () => {
  it('runs a toggle shortcut only once while the physical key is held', () => {
    const handler = vi.fn();
    renderHook(() =>
      useGlobalHotkeys([playPauseHotkey], { 'play-pause': handler }),
    );

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', code: 'Space' }),
    );
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: ' ',
        code: 'Space',
        repeat: true,
      }),
    );

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('stops hold-to-play shortcuts when the window loses focus', () => {
    const stopReverse = vi.fn();
    renderHook(() =>
      useGlobalHotkeys(
        [
          {
            id: 'reverse-playback-2x',
            label: '2倍速逆再生',
            key: 'Shift+Left',
          },
        ],
        { 'reverse-playback-2x': vi.fn() },
        { 'reverse-playback-2x': stopReverse },
      ),
    );

    window.dispatchEvent(new Event('blur'));

    expect(stopReverse).toHaveBeenCalledTimes(1);
  });

  it('starts and stops a modified reverse shortcut on physical key events', () => {
    const startReverse = vi.fn();
    const stopReverse = vi.fn();
    renderHook(() =>
      useGlobalHotkeys(
        [
          {
            id: 'reverse-playback-2x',
            label: '2倍速逆再生',
            key: 'Shift+Left',
          },
        ],
        { 'reverse-playback-2x': startReverse },
        { 'reverse-playback-2x': stopReverse },
      ),
    );

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true }),
    );
    window.dispatchEvent(
      new KeyboardEvent('keyup', { key: 'ArrowLeft', shiftKey: true }),
    );

    expect(startReverse).toHaveBeenCalledTimes(1);
    expect(stopReverse).toHaveBeenCalledTimes(1);
  });
});

describe('owned reverse key release after editor focus', () => {
  it.each([
    ['slow', 'Left', {}],
    ['2x', 'Shift+Left', { shiftKey: true }],
    ['4x', 'Alt+Left', { altKey: true }],
    ['6x', 'CommandOrControl+Left', { metaKey: true }],
  ] as const)(
    'finishes %s without consuming an editor keyup',
    (suffix, key, modifiers) => {
      const platform = vi
        .spyOn(navigator, 'platform', 'get')
        .mockReturnValue('MacIntel');
      const id = 'reverse-playback-' + suffix;
      const start = vi.fn();
      const finish = vi.fn();
      const binding = [{ id, key, label: id }];
      const hook = renderHook(() =>
        useGlobalHotkeys(binding, { [id]: start }, { [id]: finish }),
      );
      const editor = document.body.appendChild(
        document.createElement('textarea'),
      );
      const edit = vi.fn((event: Event) => event.stopPropagation());
      editor.addEventListener('keyup', edit);
      const send = (
        where: EventTarget,
        type: string,
        k = 'ArrowLeft',
      ): boolean =>
        where.dispatchEvent(
          new KeyboardEvent(type, {
            key: k,
            code: k,
            ...modifiers,
            bubbles: true,
            cancelable: true,
          }),
        );
      try {
        send(editor, 'keydown');
        send(editor, 'keyup');
        expect(start).not.toHaveBeenCalled();
        expect(finish).not.toHaveBeenCalled();
        send(window, 'keydown');
        expect(start).toHaveBeenCalledOnce();
        editor.focus();
        send(editor, 'keyup', 'ArrowRight');
        expect(finish).not.toHaveBeenCalled();
        expect(send(editor, 'keyup')).toBe(true);
        expect(finish).toHaveBeenCalledOnce();
        send(editor, 'keyup');
        expect(edit).toHaveBeenCalledTimes(4);
        expect(finish).toHaveBeenCalledOnce();
      } finally {
        hook.unmount();
        editor.remove();
        platform.mockRestore();
      }
    },
  );
});

it.each([false, true])(
  'restores the prior playing=%s state and rate after a forward hold ends in a note',
  (playing) => {
    const id = 'skip-forward-medium';
    const binding = [{ id, label: id, key: 'Shift+Right' }];
    const before = { playing, rate: 1.25 };
    let state = before;
    const hook = renderHook(() => {
      const forward = useHeldPlayback(
        () => state,
        (next) => {
          state = next;
        },
      );
      useGlobalHotkeys(
        binding,
        { [id]: () => forward.start(id, 2) },
        { [id]: () => forward.stop(id) },
      );
    });
    const editor = document.body.appendChild(
      document.createElement('textarea'),
    );
    editor.addEventListener('keyup', (event) => event.stopPropagation());
    try {
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowRight',
          code: 'ArrowRight',
          shiftKey: true,
        }),
      );
      expect(state).toEqual({ playing: true, rate: 2 });
      editor.focus();
      const release = new KeyboardEvent('keyup', {
        key: 'ArrowRight',
        code: 'ArrowRight',
        bubbles: true,
        cancelable: true,
      });
      editor.dispatchEvent(release);
      expect(state).toEqual(before);
      expect(release.defaultPrevented).toBe(false);
    } finally {
      hook.unmount();
      editor.remove();
    }
  },
);

it('finishes the recorded forward speed after Shift is released in an editor', () => {
  const medium = 'skip-forward-medium';
  const small = 'skip-forward-small';
  const bindings = [
    { id: medium, label: medium, key: 'Shift+Right' },
    { id: small, label: small, key: 'Right' },
  ];
  const before = { playing: false, rate: 1.25 };
  let state = before;
  const smallRelease = vi.fn();
  const mediumRelease = vi.fn();
  const hook = renderHook(() => {
    const forward = useHeldPlayback(
      () => state,
      (next) => {
        state = next;
      },
    );
    useGlobalHotkeys(
      bindings,
      { [medium]: () => forward.start(medium, 2) },
      {
        [small]: () => {
          smallRelease();
          forward.stop(small);
        },
        [medium]: () => {
          mediumRelease();
          forward.stop(medium);
        },
      },
    );
  });
  const editor = document.body.appendChild(document.createElement('textarea'));
  const control = document.body.appendChild(document.createElement('button'));
  editor.addEventListener('keyup', (event) => event.stopPropagation());
  const key = (
    target: EventTarget,
    type: string,
    code: string,
    value: string,
    shiftKey = false,
  ): KeyboardEvent => {
    const event = new KeyboardEvent(type, {
      key: value,
      code,
      shiftKey,
      bubbles: true,
      cancelable: true,
    });
    target.dispatchEvent(event);
    return event;
  };
  try {
    control.focus();
    key(control, 'keydown', 'ArrowRight', 'ArrowRight', true);
    expect(state).toEqual({ playing: true, rate: 2 });
    editor.focus();
    expect(key(editor, 'keyup', 'ShiftLeft', 'Shift').defaultPrevented).toBe(
      false,
    );
    expect(mediumRelease).not.toHaveBeenCalled();
    control.focus();
    expect(
      key(control, 'keyup', 'ArrowRight', 'ArrowRight').defaultPrevented,
    ).toBe(true);
    expect(state).toEqual(before);
    expect(mediumRelease).toHaveBeenCalledOnce();
    expect(smallRelease).not.toHaveBeenCalled();
  } finally {
    hook.unmount();
    editor.remove();
    control.remove();
  }
});

it('dispatches the movie camera once unless an exact archive shortcut owns the input', () => {
  const dispatch = vi.fn();
  const press = (key: string, code: string) =>
    new KeyboardEvent('keydown', { key, code, shiftKey: true, cancelable: true });
  const keys = [
    { id: 'toggle-angle1', label: 'First', key: 'Shift+1' },
    { id: 'action-away-pass', label: 'Away', key: 'Shift+1' },
    { id: 'toggle-angle2', label: 'Second', key: 'Shift+2' },
    { id: 'codewindow-source', label: 'Code', key: 'Shift+@', recordingKeyId: chordId(press('@', 'Digit2')) },
  ];
  const handlers = Object.fromEntries(keys.map(({ id }) => [id, () => dispatch(id)]));
  renderHook(() => useGlobalHotkeys(keys, handlers, undefined, 'workspace'));
  window.dispatchEvent(press('!', 'Digit1'));
  window.dispatchEvent(press('@', 'Digit2'));
  window.dispatchEvent(press('"', 'Digit2'));
  expect(dispatch.mock.calls).toEqual([['toggle-angle1'], ['codewindow-source'], ['toggle-angle2']]);
});
