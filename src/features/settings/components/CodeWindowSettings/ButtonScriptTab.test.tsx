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
