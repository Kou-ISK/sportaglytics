// @vitest-environment jsdom
import React from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../types/settings/coreTypes';
import { CodingPanelWindowEditPane } from './CodingPanelWindowEditPane';
import { editShortcutIssues } from './editShortcutIssues';

afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});
const first: CodeWindowButton = {
  id: 'a',
  name: 'Same',
  type: 'action',
  x: 10,
  y: 10,
  width: 80,
  height: 30,
  hotkey: 'F5',
};
const second: CodeWindowButton = {
  ...first,
  id: 'b',
  y: 70,
  hotkey: undefined,
  copiedRecordingKey: 'C',
  showHotkey: true,
};
const layout: CodeWindowLayout = {
  id: 'local',
  name: 'local',
  canvasWidth: 400,
  canvasHeight: 300,
  buttons: [first, second],
};
const workspace = [{ id: 'play-pause', label: 'Play', key: 'Space' }];
function inspect() {
  const change = vi.fn();
  function Example(): React.ReactElement {
    const [value, set] = React.useState(layout);
    return (
      <CodingPanelWindowEditPane
        workspaceKeys={workspace}
        layout={value}
        onLayoutChange={(next) => {
          change(next);
          set(next);
        }}
      />
    );
  }
  const { container } = render(<Example />);
  const a = container.querySelector('[data-code-window-button="a"]')!;
  const b = container.querySelector('[data-code-window-button="b"]')!;
  fireEvent.mouseDown(a, { button: 0 });
  fireEvent.mouseUp(document);
  fireEvent.mouseDown(b, { button: 0, shiftKey: true });
  fireEvent.mouseUp(document);
  fireEvent.contextMenu(b);
  // Locate the actual inspector controls without computing the accessible
  // name of every canvas, toolbar and hidden tab button for each edit.
  const dialog = screen.getByRole('dialog', { name: 'ボタン Inspector' });
  const title = dialog.getAttribute('aria-labelledby');
  expect(dialog.querySelectorAll('[id="' + title + '"]')).toHaveLength(1);
  const inspector = within(dialog);
  const capture = inspector.getByLabelText('ホットキーを設定', { selector: 'button' });
  return { capture, change, inspector };
}

it('keeps fallback focus inside the Inspector without stealing a focused control', () => {
  const { capture, change } = inspect();
  const dialog = screen.getByRole('dialog', { name: 'ボタン Inspector' });
  const shell = dialog.parentElement;
  if (!shell) throw new Error('Dialog has no focus trap');
  capture.focus();
  expect(document.activeElement).toBe(capture);
  shell.focus();
  expect(document.activeElement).toBe(dialog);
  capture.focus();
  expect(document.activeElement).toBe(capture);
  expect(change).not.toHaveBeenCalled();
});

it('edits one inspected binding, including inherited metadata, and can undo the whole change', () => {
  const errors = vi.spyOn(console, 'error');
  const { capture, change, inspector } = inspect();
  expect(capture.textContent).toBe('C');
  fireEvent.click(capture);
  fireEvent.keyDown(capture, { key: 'F5', code: 'F5' });
  const [a, b] = change.mock.lastCall![0].buttons;
  expect(a).toEqual(first);
  expect(b).toEqual({ ...second, hotkey: 'F5', copiedRecordingKey: undefined });
  expect(inspector.getByRole('alert').textContent).toContain('重複');
  fireEvent.click(capture);
  fireEvent.keyDown(capture, { key: ' ', code: 'Space' });
  expect(inspector.getByRole('alert').textContent).toContain('Play');
  fireEvent.click(capture);
  fireEvent.keyDown(capture, {
    key: 'F7',
    code: 'F7',
    altKey: true,
    shiftKey: true,
  });
  expect(inspector.queryByRole('alert')).toBeNull();
  expect(change.mock.lastCall![0].buttons[1].hotkey).toBe('Alt+Shift+F7');
  fireEvent.click(inspector.getByLabelText('閉じる', { selector: 'button' }));
  fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
  expect(change.mock.lastCall![0].buttons[1].hotkey).toBe('Space');
  fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
  fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
  expect(change.mock.lastCall![0]).toEqual(layout);
  expect(errors.mock.calls.some(([message]) => String(message).includes('same key'))).toBe(false);
});

it.each(['Delete', 'Backspace'])(
  'requires two separate %s presses and never removes another selected button',
  (key) => {
    const { capture, change } = inspect();
    fireEvent.click(capture);
    fireEvent.keyDown(capture, { key });
    fireEvent.keyDown(capture, { key, repeat: true });
    expect(change).not.toHaveBeenCalled();
    fireEvent.keyDown(capture, { key: 'Escape' });
    expect(capture.textContent).toBe('C');
    fireEvent.click(capture);
    fireEvent.keyDown(capture, { key });
    fireEvent.keyDown(capture, { key });
    expect(change).toHaveBeenCalledTimes(1);
    expect(change.mock.lastCall![0].buttons).toEqual([
      first,
      { ...second, copiedRecordingKey: undefined, showHotkey: false },
    ]);
    expect(capture.textContent).toBe('未設定');
  },
);

it('leaves text input and IME alone and does not capture after switching tabs', () => {
  const { capture, change } = inspect();
  fireEvent.click(capture);
  for (const key of ['Shift', 'Alt', 'Meta', 'Control', 'Process', 'Dead'])
    fireEvent.keyDown(capture, { key });
  fireEvent.keyDown(capture, { key: ' ', isComposing: true });
  fireEvent.keyDown(capture, { key: 'Enter', keyCode: 229 });
  fireEvent.blur(capture);
  fireEvent.keyDown(
    screen.getByRole('textbox', { name: 'ボタン名（自由入力）' }),
    { key: 'u' },
  );
  fireEvent.click(capture);
  fireEvent.click(screen.getByRole('tab', { name: /スクリプト/ }));
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'スクリプト' }), {
    key: 'k',
  });
  expect(change).not.toHaveBeenCalled();
});

it('warns about an inert script without taking a valid key out of circulation', () => {
  const invalid = {
    ...second,
    hotkey: 'F5',
    copiedRecordingKey: undefined,
    scriptSource: 'UNKNOWN',
  };
  const issues = editShortcutIssues(
    { ...layout, buttons: [first, invalid] },
    workspace,
  );
  expect([...issues.keys()]).toEqual(['b']);
  expect(issues.get('b')).not.toContain('重複');
  expect(editShortcutIssues(layout, workspace).size).toBe(0);
});

it('preserves explicit assignment of deletion keys and modified keys', () => {
  const { capture, change } = inspect();
  fireEvent.click(capture);
  fireEvent.keyDown(capture, { key: 'Delete' });
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.click(dialog.getByRole('button', { name: 'Delete を割り当てる' }));
  expect(change.mock.lastCall![0].buttons[1].hotkey).toBe('Delete');
  fireEvent.click(capture);
  fireEvent.keyDown(capture, { key: 'Backspace', shiftKey: true });
  expect(change.mock.lastCall![0].buttons[1].hotkey).toBe('Shift+Backspace');
});
