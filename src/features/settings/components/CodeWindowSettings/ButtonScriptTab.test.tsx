// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ButtonScriptTab } from './ButtonScriptTab';

afterEach(cleanup);
describe('ButtonScriptTab', () => {
  it('edits a reference ID without rewriting the source or trimming', () => {
    const change = vi.fn();
    render(<ButtonScriptTab source={'SHOW "ok"\r\n'} onChange={change} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'ボタンID' }), {
      target: { value: ' team ' },
    });
    expect(change.mock.calls).toEqual([['scriptIdentifier', ' team ']]);
  });

  it('opts in without changing source or reference ID', () => {
    const change = vi.fn();
    render(<ButtonScriptTab source={'SHOW "ok"'} onChange={change} />);
    const option = screen.getByRole<HTMLInputElement>('checkbox', {
      name: /SHOW の出力/,
    });
    expect(option.checked).toBe(false);
    fireEvent.click(option);
    expect(change.mock.calls).toEqual([['showScriptOutput', true]]);
  });

  it('retains mixed original line endings, spacing and unknown commands outside the edit', () => {
    const change = vi.fn();
    render(
      <ButtonScriptTab source={' one\r\n two \nUNKNOWN\r'} onChange={change} />,
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'スクリプト' }), {
      target: { value: ' one\n test \nUNKNOWN\n' },
    });
    expect(change).toHaveBeenCalledWith(
      'scriptSource',
      ' one\r\n test \nUNKNOWN\r',
    );
  });
});

it('allows edits to native script source but explicitly says it cannot run', () => {
  const change = vi.fn();
  render(
    <ButtonScriptTab nativeDraft source={'SHOW "old"\r\n'} onChange={change} />,
  );
  expect(
    screen.getByText(/このボタンのスクリプトは実行されません/),
  ).toBeTruthy();
  expect(screen.queryByRole('checkbox', { name: /SHOW の出力/ })).toBeNull();
  fireEvent.change(screen.getByRole('textbox', { name: 'スクリプト' }), {
    target: { value: 'SHOW "new"\n' },
  });
  expect(change).toHaveBeenCalledWith('scriptSource', 'SHOW "new"\r\n');
});
