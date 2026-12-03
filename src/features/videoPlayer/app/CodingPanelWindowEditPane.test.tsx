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
