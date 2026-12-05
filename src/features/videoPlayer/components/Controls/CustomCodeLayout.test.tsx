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
} from '../../../../types/settings/coreTypes';
import { CustomCodeLayout } from './CustomCodeLayout';

afterEach(cleanup);

const button = (
  id: string,
  fields: Partial<CodeWindowButton> = {},
): CodeWindowButton => ({
  id,
  type: 'action',
  name: id,
  x: 0,
  y: 0,
  height: 36,
  width: 190,
  ...fields,
});

it('keeps opt-in SHOW separate from the clicked button name and blocks invalid or native output', () => {
  const onButtonClick = vi.fn();
  const layout: CodeWindowLayout = {
    id: 'code',
    name: 'Test',
    canvasWidth: 400,
    canvasHeight: 200,
    buttons: [
      button('other', { name: '同名', scriptIdentifier: 'other' }),
      button('team', { name: '同名', scriptIdentifier: 'team' }),
      button('scrum', {
        name: 'スクラム',
        scriptSource: 'SHOW #"team"',
        showScriptOutput: true,
      }),
      button('legacy', { scriptSource: 'SHOW "Tooltip only"' }),
      button('native', {
        type: 'native',
        scriptSource: 'SHOW "Must not display"',
        showScriptOutput: true,
      }),
      button('blocked', {
        scriptSource: 'SHOW #"team" + #"missing"',
        showScriptOutput: true,
      }),
    ],
  };
  const canvas = (input: CodeWindowLayout) => (
    <CustomCodeLayout
      layout={input}
      teamContext={{ team1Name: '', team2Name: '' }}
      activeButtonIds={['scrum']}
      activeLabelButtons={{}}
      isRecording
      selectedTimelineLabels={[]}
      layoutContainerRef={React.createRef()}
      onButtonClick={onButtonClick}
    />
  );
  const { rerender, container } = render(canvas(layout));
  expect(screen.getAllByLabelText('SHOW 出力')).toHaveLength(1);
  expect(screen.getByLabelText('SHOW 出力').textContent).toBe('同名');
  expect(
    container
      .querySelector('[data-code-window-button="legacy"]')
      ?.getAttribute('title'),
  ).toContain('Tooltip only');
  expect(
    screen
      .getByText('⚠ blocked')
      .closest('[data-code-window-button]')
      ?.getAttribute('title'),
  ).toContain('参照先のボタンIDがありません（ID:「missing」）');
  const target = container.querySelector<HTMLElement>(
    '[data-code-window-button="scrum"]',
  );
  if (!target) throw new Error('Record button missing');
  expect(within(target).getByText('スクラム')).toBeTruthy();
  expect(onButtonClick).not.toHaveBeenCalled();
  fireEvent.click(within(target).getByLabelText('SHOW 出力'));
  expect(onButtonClick).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ id: 'scrum', name: 'スクラム' }),
  );

  rerender(
    canvas({
      ...layout,
      buttons: layout.buttons.map((entry) =>
        entry.id === 'team' ? { ...entry, name: '青チーム' } : entry,
      ),
    }),
  );
  expect(screen.getByLabelText('SHOW 出力').textContent).toBe('青チーム');
  rerender(
    canvas({
      ...layout,
      buttons: [
        ...layout.buttons,
        button('duplicate', { scriptIdentifier: 'team' }),
      ],
    }),
  );
  expect(screen.queryByLabelText('SHOW 出力')).toBeNull();
  expect(
    screen
      .getByText('⚠ スクラム')
      .closest('[data-code-window-button]')
      ?.getAttribute('title'),
  ).toContain('重複しています（ID:「team」）');
  expect(onButtonClick).toHaveBeenCalledTimes(1);

  // Restoring a unique ID recovers the same button, not a replacement record.
  rerender(canvas(layout));
  expect(within(target).getByLabelText('SHOW 出力').textContent).toBe('同名');
  fireEvent.click(target);
  expect(onButtonClick).toHaveBeenCalledTimes(2);
  expect(onButtonClick).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: 'scrum', name: 'スクラム' }),
  );
});
