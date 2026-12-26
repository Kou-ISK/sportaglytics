// @vitest-environment jsdom
import React from 'react';
import {
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CodingPanelWindowEditPane } from './CodingPanelWindowEditPane';
import { useCodeWindowRecordingKeys } from './useCodeWindowRecordingKeys';
import { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from '../components/Controls/gateways/codeWindowRuntimeFileGateway';
import type { CodeWindowLayout } from '../../../types/settings/coreTypes';
import { editShortcutIssues } from './editShortcutIssues';

afterEach(cleanup);
function original(): CodeWindowLayout {
  const rect = { width: 120, height: 40, x: 0, y: 0 };
  return {
    id: 'desk',
    name: 'Test',
    canvasWidth: 320,
    canvasHeight: 200,
    nativeDraft: {
      format: 'sportscode-edit-only-v1',
      links: [],
      offsetX: 0,
      offsetY: 0,
      fallbackRefs: [],
      omittedWindowFields: [],
      omittedButtonFields: [],
      omittedScriptFields: [],
      omittedLinkFields: [],
    },
    buttons: [
      {
        ...rect,
        id: 'row',
        name: 'Play',
        type: 'native',
        nativeOrigin: {
          ref: 1,
          kind: 0,
          role: 'code',
          shortcut: {
            keys: 'c',
            unmodifiedKeys: 'c',
            keyCode: 8,
            modifierFlags: 0,
          },
          sourceTiming: {
            customLeadEnabled: true,
            customLeadSeconds: 2,
            lagEnabled: false,
            lagReactive: false,
          },
        },
      },
      {
        ...rect,
        id: 'tag',
        y: 60,
        name: 'Side',
        type: 'native',
        nativeOrigin: {
          ref: 2,
          kind: 1,
          role: 'label',
          shortcutReadStatus: 'unassigned',
          secondaryName: 'Position',
        },
      },
    ],
  };
}

it('edits one imported key, keeps the archive, clears it and restores the original', () => {
  const layout = original();
  let last = layout;
  function Editor() {
    const [doc, setDoc] = React.useState(layout);
    return (
      <CodingPanelWindowEditPane
        layout={doc}
        onLayoutChange={(next) => {
          last = next;
          setDoc(next);
        }}
      />
    );
  }
  render(<Editor />);
  fireEvent.mouseDown(
    screen.getByRole('combobox', { name: '取り込んだボタンを選ぶ' }),
  );
  fireEvent.click(screen.getByRole('option', { name: '1. Play' }));
  const field = screen.getByRole('button', { name: 'ホットキーを設定' });
  fireEvent.click(field);
  fireEvent.keyDown(field, { key: 'u', code: 'KeyU', isComposing: true });
  expect(last.buttons[0].workingShortcut).toBeUndefined();
  fireEvent.keyDown(field, { key: 'U', code: 'KeyU', shiftKey: true });
  expect(last.buttons[0].workingShortcut).toEqual({
    key: 'Shift+U',
    show: true,
  });
  expect(last.buttons[1]).toEqual(layout.buttons[1]);
  expect(last.buttons[0].nativeOrigin).toEqual(
    original().buttons[0].nativeOrigin,
  );
  fireEvent.click(field);
  fireEvent.keyDown(field, { key: 'Delete' });
  fireEvent.keyDown(field, { key: 'Delete', repeat: true });
  expect(last.buttons[0].workingShortcut?.key).toBe('Shift+U');
  fireEvent.keyDown(field, { key: 'Delete' });
  expect(last.buttons[0].workingShortcut).toEqual({ key: null, show: false });
  fireEvent.click(screen.getByRole('button', { name: '原本のキー設定に戻す' }));
  expect(last.buttons[0].workingShortcut).toBeUndefined();
  expect(createCodeWindowFilePayload(last).version).toBe(4);
});

it('persists explicit removal and a new label shortcut, also in Label mode, never bypassing a blocked program', () => {
  const layout = original();
  const [row, tag] = layout.buttons;
  row.workingShortcut = { key: null, show: false };
  tag.workingShortcut = { key: 'Shift+C', show: true };
  const file = JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
  expect(file.version).toBe(11);
  expect(isCodeWindowFilePayload(file)).toBe(true);
  expect(isCodeWindowFilePayload({ ...file, version: 4 })).toBe(false);
  const activate = vi.fn();
  const { rerender } = renderHook(
    ({ doc, label }: { doc: CodeWindowLayout; label: boolean }) => {
      const p = resolveRecordingLayout(doc);
      return useCodeWindowRecordingKeys(
        p.layout?.buttons.filter((b) => !p.unavailable.has(b.id)),
        [],
        activate,
        label,
      );
    },
    { initialProps: { doc: file.layout as CodeWindowLayout, label: false } },
  );
  const press = (shiftKey: boolean) =>
    fireEvent.keyDown(window, {
      key: shiftKey ? 'C' : 'c',
      code: 'KeyC',
      shiftKey,
    });
  press(false);
  press(true);
  rerender({ doc: file.layout, label: true });
  press(false);
  press(true);
  expect(activate.mock.calls.map(([b]) => b.id)).toEqual(['tag', 'tag']);
  row.workingShortcut = { key: 'Shift+C', show: true };
  expect(editShortcutIssues(layout).size).toBe(2);
  rerender({ doc: layout, label: false });
  press(true);
  expect(activate).toHaveBeenCalledTimes(2);
  const blocked = original();
  blocked.buttons[0].workingShortcut = { key: 'Shift+C', show: true };
  blocked.buttons[0].scriptSource = 'NOT_A_COMMAND';
  rerender({ doc: blocked, label: false });
  press(true);
  expect(activate).toHaveBeenCalledTimes(2);
  expect(editShortcutIssues(blocked).get('row')).toContain('Shift+C');
  for (const invalid of [
    null,
    {},
    { key: 'Shift', show: true },
    { key: null, show: true },
    { key: 'C+D', show: false },
  ]) {
    file.layout.buttons[0].workingShortcut = invalid;
    expect(isCodeWindowFilePayload(file)).toBe(false);
  }
});
