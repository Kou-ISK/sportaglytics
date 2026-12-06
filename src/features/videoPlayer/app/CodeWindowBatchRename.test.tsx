// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CodeWindowBatchRename } from './CodeWindowBatchRename';
import { CODING_PANEL_WINDOW_CREATION_ACTIONS_ID } from './CodingPanelWindowToolbar';
import type { CodeWindowLayout } from '../../../types/settings/coreTypes';

afterEach(cleanup);
it('previews the CSV set and applies one edit without changing IDs or scripts', async () => {
  const layout: CodeWindowLayout = {
    id: 'doc',
    name: 'Demo',
    canvasWidth: 400,
    canvasHeight: 300,
    buttons: [
      {
        id: 'anchor',
        type: 'action',
        x: 0,
        y: 0,
        width: 100,
        height: 28,
        name: '元の名前',
        scriptIdentifier: 'team-a',
        scriptSource: 'SHOW "ready"',
      },
    ],
  };
  const commit = vi.fn(() => true);
  const { baseElement } = render(
    <>
      <div id={CODING_PANEL_WINDOW_CREATION_ACTIONS_ID} />
      <CodeWindowBatchRename layout={layout} onApply={commit} />
    </>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'ボタン名を一括変更' }));
  const file = new File([''], 'batch_rename.csv');
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () =>
      new TextEncoder().encode(',第1試合,第2試合\r\nteam-a,南,北').buffer,
  });
  fireEvent.change(baseElement.querySelector('input[type=file]')!, {
    target: { files: [file] },
  });
  await screen.findByText('team-a: 元の名前 → 南');
  expect(commit).not.toHaveBeenCalled();
  fireEvent.mouseDown(screen.getByRole('combobox', { name: '名前のセット' }));
  fireEvent.click(await screen.findByRole('option', { name: '第2試合' }));
  await screen.findByText('team-a: 元の名前 → 北');
  fireEvent.click(screen.getByRole('button', { name: '名前を変更' }));
  expect(commit).toHaveBeenCalledOnce();
  expect(commit).toHaveBeenCalledWith({
    ...layout,
    buttons: [{ ...layout.buttons[0], name: '北' }],
  });
  expect(layout.buttons[0].name).toBe('元の名前');
});
