// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CodingPanelWindowEditPane } from './CodingPanelWindowEditPane';
import type { CodeWindowButton } from '../../../types/settings/coreTypes';

afterEach(cleanup);
it('can inspect either same-name imported button even at exactly the same coordinates', () => {
  const shared = {
    type: 'native',
    name: 'Same name',
    x: 20,
    y: 20,
    width: 100,
    height: 32,
  } as const;
  const buttons: CodeWindowButton[] = [
    { ...shared, id: 'below', scriptIdentifier: 'below' },
    { ...shared, id: 'above', scriptIdentifier: 'above' },
  ];
  render(
    <CodingPanelWindowEditPane
      layout={{
        id: 'draft',
        name: 'draft',
        buttons,
        canvasWidth: 500,
        canvasHeight: 400,
      }}
      onLayoutChange={vi.fn()}
    />,
  );
  fireEvent.mouseDown(
    screen.getByRole('combobox', { name: '取り込んだボタンを選ぶ' }),
  );
  fireEvent.click(screen.getByRole('option', { name: '1. Same name' }));
  fireEvent.click(screen.getByRole('tab', { name: /スクリプト/ }));
  expect(
    screen.getByRole<HTMLInputElement>('textbox', { name: 'ボタンID' }).value,
  ).toBe('below');
});

it('authors and validates only the inspected script with multiple buttons selected', () => {
  const anchor: CodeWindowButton = {
    id: 'anchor',
    type: 'action',
    name: '都立大',
    scriptIdentifier: 'team',
    x: 20,
    y: 20,
    width: 120,
    height: 32,
  };
  const target: CodeWindowButton = {
    ...anchor,
    id: 'target',
    name: 'Scrum',
    scriptIdentifier: undefined,
    y: 65,
  };
  const changed = vi.fn();
  function Example() {
    const [layout, setLayout] = React.useState({
      id: 'local',
      name: 'local',
      buttons: [anchor, target],
      canvasWidth: 500,
      canvasHeight: 400,
    });
    return (
      <CodingPanelWindowEditPane
        layout={layout}
        onLayoutChange={(next) => {
          changed(next);
          setLayout({ ...layout, buttons: next.buttons });
        }}
      />
    );
  }
  const { container } = render(<Example />);
  const a = container.querySelector('[data-code-window-button="anchor"]')!;
  const b = container.querySelector('[data-code-window-button="target"]')!;
  fireEvent.mouseDown(a, { button: 0 });
  fireEvent.mouseUp(document);
  fireEvent.mouseDown(b, { button: 0, shiftKey: true });
  fireEvent.mouseUp(document);
  expect(getComputedStyle(a).outline).not.toBe('');
  expect(getComputedStyle(b).outline).not.toBe('');
  fireEvent.contextMenu(b);
  fireEvent.click(screen.getByRole('tab', { name: /スクリプト/ }));
  const script = screen.getByRole('textbox', { name: 'スクリプト' });
  fireEvent.change(script, { target: { value: 'RENAME #"missing"' } });
  expect(screen.getByRole('alert').textContent).toContain('ID:「missing」');
  fireEvent.change(script, {
    target: { value: 'RENAME #"team" + " スクラム"\nSHOW "準備完了"' },
  });
  expect(
    screen.getByRole('status', { name: 'スクリプトのプレビュー' }).textContent,
  ).toContain('ボタン名：都立大 スクラム');
  expect(
    screen.getByRole('status', { name: 'スクリプトのプレビュー' }).textContent,
  ).toContain('SHOW：準備完了');
  fireEvent.click(screen.getByRole('checkbox', { name: /SHOW の出力/ }));
  expect(changed.mock.lastCall?.[0].buttons[0]).toEqual(anchor);
  expect(changed.mock.lastCall?.[0].buttons[1]).toMatchObject({
    id: 'target',
    name: 'Scrum',
    showScriptOutput: true,
    scriptSource: 'RENAME #"team" + " スクラム"\nSHOW "準備完了"',
  });
});

it('checks a whole imported program while editing without starting a recording or rewriting its source', () => {
  const shared = { x: 10, y: 10, width: 100, height: 36 };
  const program = 'IF (BUTTON #"p" STATE=1, RENAME "Live")\nMOVE BUTTON FRONT';
  const buttons: CodeWindowButton[] = [
    {
      ...shared,
      id: 'phase',
      name: 'Phase',
      type: 'native',
      scriptIdentifier: 'p',
      nativeOrigin: { ref: 1, kind: 0, role: 'code' },
    },
    {
      ...shared,
      y: 60,
      id: 'tag',
      type: 'native',
      name: 'Old',
      scriptSource: program,
      nativeOrigin: { ref: 2, kind: 1, role: 'label', secondaryName: 'Review' },
    },
  ];
  const original = structuredClone(buttons);
  const changed = vi.fn();
  function Example() {
    const [items, setItems] = React.useState(buttons);
    return (
      <CodingPanelWindowEditPane
        layout={{
          id: 'draft',
          name: 'draft',
          buttons: items,
          canvasWidth: 500,
          canvasHeight: 400,
          nativeDraft: {
            format: 'sportscode-edit-only-v1',
            offsetX: 0,
            offsetY: 0,
            fallbackRefs: [],
            omittedWindowFields: [],
            omittedButtonFields: [],
            omittedScriptFields: [],
            omittedLinkFields: [],
            links: [],
          },
        }}
        onLayoutChange={(next) => {
          changed(next);
          setItems(next.buttons);
        }}
      />
    );
  }
  render(<Example />);
  fireEvent.mouseDown(
    screen.getByRole('combobox', { name: '取り込んだボタンを選ぶ' }),
  );
  fireEvent.click(screen.getByRole('option', { name: '2. Old' }));
  fireEvent.click(screen.getByRole('tab', { name: /スクリプト/ }));
  expect(screen.getByRole('alert').textContent).toContain('条件待ち');
  expect(changed).not.toHaveBeenCalled();
  const script = screen.getByRole('textbox', { name: 'スクリプト' });
  fireEvent.change(script, { target: { value: program + '\nUNKNOWN' } });
  expect(screen.getByRole('alert').textContent).toContain('未対応');
  const edited = program.replace('"Live")', '"Live", RENAME "Off")');
  fireEvent.change(script, { target: { value: edited } });
  const preview = screen.getByRole('status', {
    name: 'スクリプトのプレビュー',
  }).textContent;
  expect(preview).toContain('ラベル値：Off');
  expect(preview).toContain('前面');
  expect(changed.mock.lastCall?.[0].buttons[1]).toMatchObject({
    name: 'Old',
    scriptSource: edited,
  });
  expect(buttons).toEqual(original);
});

it('distinguishes an imported label tally from a count of clips in Edit', () => {
  render(
    <CodingPanelWindowEditPane
      layout={{
        id: 'draft',
        name: 'draft',
        canvasWidth: 500,
        canvasHeight: 400,
        buttons: [
          {
            id: 'count',
            x: 0,
            y: 0,
            width: 110,
            height: 36,
            type: 'native',
            name: 'Labels',
            nativeOrigin: { ref: 1, kind: 0, role: 'code' },
            scriptSource:
              '$all = LABELS IN INSTANCES WHERE ROW = "Drive"\nSHOW COUNT $all',
          },
        ],
        nativeDraft: {
          format: 'sportscode-edit-only-v1',
          offsetX: 0,
          offsetY: 0,
          fallbackRefs: [],
          omittedWindowFields: [],
          omittedButtonFields: [],
          omittedScriptFields: [],
          omittedLinkFields: [],
          links: [],
        },
      }}
      onLayoutChange={vi.fn()}
    />,
  );
  fireEvent.mouseDown(
    screen.getByRole('combobox', { name: '取り込んだボタンを選ぶ' }),
  );
  fireEvent.click(screen.getByRole('option', { name: '1. Labels' }));
  fireEvent.click(screen.getByRole('tab', { name: /スクリプト/ }));
  const preview = screen.getByRole('status', {
    name: 'スクリプトのプレビュー',
  }).textContent;
  expect(preview).toContain('ラベル延べ数');
  expect(preview).toContain('Drive');
});
