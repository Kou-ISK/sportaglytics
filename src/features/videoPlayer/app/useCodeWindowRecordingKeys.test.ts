// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { CodeWindowButton } from '../../../types/settings/coreTypes';
import { recordingKeyForShortcut } from '../../../types/settings/nativeShortcut';
import { useCodeWindowRecordingKeys } from './useCodeWindowRecordingKeys';

const code: CodeWindowButton = {
  id: 'code',
  type: 'action',
  name: 'Code',
  x: 0,
  y: 0,
  width: 40,
  height: 30,
  copiedRecordingKey: 'C',
};
const label: CodeWindowButton = {
  ...code,
  id: 'label',
  type: 'label',
  copiedRecordingKey: 'Shift+C',
};

it('requires the complete archived tuple', () => {
  const archived = {
    keys: 'c',
    unmodifiedKeys: 'c',
    keyCode: 8,
    modifierFlags: 0,
  };
  expect(recordingKeyForShortcut(archived)).toBe('C');
  expect(
    recordingKeyForShortcut({ ...archived, keys: 'C', modifierFlags: 131072 }),
  ).toBe('Shift+C');
  for (const changed of [
    { keys: 'C' },
    { keys: '' },
    { keyCode: 9 },
    { unmodifiedKeys: 'k' },
    { modifierFlags: 1 },
    { modifierFlags: 2 ** 32 },
  ]) {
    expect(
      recordingKeyForShortcut({ ...archived, ...changed }),
    ).toBeUndefined();
  }
});

it('requires matching position, character and modifiers, and yields to editors, IME, and existing keys', () => {
  const activate = vi.fn();
  const { rerender } = renderHook(
    ({ buttons, reserved, labelMode }) =>
      useCodeWindowRecordingKeys(
        buttons,
        reserved ? [{ id: 'existing', key: 'c', label: 'Existing' }] : [],
        activate,
        labelMode,
      ),
    {
      initialProps: {
        buttons: [code, label],
        reserved: false,
        labelMode: false,
      },
    },
  );
  const press = (init: KeyboardEventInit = {}, target: EventTarget = window) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'c',
        code: 'KeyC',
        bubbles: true,
        cancelable: true,
        ...init,
      }),
    );
  const editor = document.createElement('input');
  document.body.append(editor);
  press({}, editor);
  editor.remove();
  for (const init of [
    { key: 'k' },
    { code: 'KeyK' },
    { repeat: true },
    { isComposing: true },
    { keyCode: 229 },
    { ctrlKey: true },
    { altKey: true },
    { metaKey: true },
    { key: 'C' },
    { shiftKey: true },
  ])
    press(init);
  expect(activate).not.toHaveBeenCalled();
  press();
  press({ key: 'C', shiftKey: true });
  expect(activate.mock.calls).toEqual([[code], [label]]);
  activate.mockClear();
  rerender({
    buttons: [code, { ...code, id: 'duplicate' }, label],
    reserved: false,
    labelMode: false,
  });
  press();
  rerender({ buttons: [code], reserved: true, labelMode: false });
  press();
  rerender({ buttons: [code, label], reserved: false, labelMode: true });
  press();
  expect(activate).not.toHaveBeenCalled();
  press({ key: 'C', shiftKey: true });
  expect(activate.mock.calls).toEqual([[label]]);
});

it('uses the produced character and position together across layouts and reports the mismatch', () => {
  const activate = vi.fn();
  const local = { ...code, copiedRecordingKey: undefined };
  const button = {
    ...local,
    copiedShortcutEvent: {
      keys: 'a',
      unmodifiedKeys: 'a',
      keyCode: 12,
      modifierFlags: 0,
    },
  };
  const buttons = [button];
  const { result } = renderHook(() =>
    useCodeWindowRecordingKeys(buttons, undefined, activate, false),
  );
  const press = (physical: string, key: string) =>
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          code: physical,
          key,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
  press('KeyA', 'a');
  press('KeyQ', 'q');
  expect(activate).not.toHaveBeenCalled();
  expect(result.current.some((issue) => issue.message.includes('配列'))).toBe(
    true,
  );
  press('KeyQ', 'a');
  expect(activate).toHaveBeenCalledWith(button);
  expect(result.current).toEqual([]);
});

it('shows dynamic manual key collisions and accepts the next unambiguous shortcut', () => {
  const activate = vi.fn();
  const buttons = [
    { ...code, copiedRecordingKey: undefined, hotkey: 'Shift+1' },
    { ...label, copiedRecordingKey: undefined, hotkey: 'Shift+!' },
  ];
  const reserved: [] = [];
  const { result, unmount } = renderHook(() =>
    useCodeWindowRecordingKeys(buttons, reserved, activate, false),
  );
  const press = (key: string) => act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', {
      key, code: 'Digit1', shiftKey: true, cancelable: true,
    }));
  });
  press('!');
  expect(activate).not.toHaveBeenCalled();
  expect(result.current[0]?.message).toContain('複数の手動キー');
  press('1');
  expect(activate).toHaveBeenCalledExactlyOnceWith(buttons[0]);
  expect(result.current).toEqual([]);
  unmount();
});
