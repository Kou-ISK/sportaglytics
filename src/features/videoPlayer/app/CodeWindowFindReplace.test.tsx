// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CodeWindowFindReplace } from './CodeWindowFindReplace';
import { CODING_PANEL_WINDOW_CREATION_ACTIONS_ID } from './CodingPanelWindowToolbar';
import type { CodeWindowLayout } from '../../../types/settings/coreTypes';
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const layout: CodeWindowLayout = {
  id: 'cw',
  name: 'CW',
  canvasWidth: 500,
  canvasHeight: 300,
  buttons: ['a', 'b'].map((id) => ({
    id,
    type: 'action',
    x: 0,
    y: 0,
    width: 90,
    height: 30,
    name: 'West',
  })),
};
function setup() {
  const inspect = vi.fn();
  const apply = vi.fn(() => true);
  const ui = (doc = layout, recording = false) => (
    <>
      <div id={CODING_PANEL_WINDOW_CREATION_ACTIONS_ID} />
      <input aria-label="入力" />
      <CodeWindowFindReplace
        layout={doc}
        inspect={inspect}
        onApply={apply}
        recording={recording}
      />
    </>
  );
  const { rerender } = render(ui());
  return {
    inspect,
    apply,
    update: (doc: CodeWindowLayout, recording = false) =>
      rerender(ui(doc, recording)),
  };
}
it('reserves only Option Command F while editing and ignores text, composing and repeat events', async () => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
  const { inspect } = setup();
  const chord = { code: 'KeyF', key: 'ƒ', metaKey: true, altKey: true };
  fireEvent.keyDown(screen.getByLabelText('入力'), chord);
  for (const option of [
    { isComposing: true },
    { repeat: true },
    { keyCode: 229 },
    { altKey: false },
  ]) {
    fireEvent.keyDown(window, { ...chord, ...option });
  }
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.keyDown(window, chord);
  await screen.findByRole('dialog');
  fireEvent.click(screen.getAllByText('このボタンを開く')[1]);
  expect(inspect).toHaveBeenCalledExactlyOnceWith(layout.buttons[1]);
});
it('drops stale previews, blocks recording changes and applies only the chosen duplicate by identity', async () => {
  const { apply, update } = setup();
  fireEvent.click(screen.getByRole('button', { name: 'ボタンを検索・置換' }));
  fireEvent.mouseDown(screen.getByRole('combobox', { name: '検索対象' }));
  fireEvent.click(await screen.findByRole('option', { name: 'コード名' }));
  fireEvent.change(screen.getByLabelText('検索する文字'), {
    target: { value: 'West' },
  });
  fireEvent.change(screen.getByLabelText('置換後の文字'), {
    target: { value: 'East' },
  });
  fireEvent.click(screen.getByText('すべて確認'));
  expect(screen.getByText('置換を適用')).toBeTruthy();
  const doc = { ...layout, id: 'other' };
  update(doc);
  expect(screen.queryByText('置換を適用')).toBeNull();
  update(doc, true);
  expect((screen.getByText('すべて確認') as HTMLButtonElement).disabled).toBe(
    true,
  );
  update(doc);
  fireEvent.click(screen.getAllByText('この置換を確認')[1]);
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('置換を適用'));
  expect(apply).toHaveBeenCalledExactlyOnceWith({
    ...doc,
    buttons: [layout.buttons[0], { ...layout.buttons[1], name: 'East' }],
  });
});
