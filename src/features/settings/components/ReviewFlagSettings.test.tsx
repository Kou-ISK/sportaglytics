// @vitest-environment jsdom
import React from 'react';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../../types/settings/defaults';
import { GeneralSettings } from './GeneralSettings';
import { flagSettingIssues } from './ReviewFlagSettings';
vi.mock('../../../contexts/ThemeModeContext', () => ({
  useThemeMode: () => ({ setThemeMode: vi.fn() }),
}));
afterEach(cleanup);
it('configures named flags with independent keys while retaining the existing settings', async () => {
  const save = vi.fn().mockResolvedValue(true);
  render(<GeneralSettings settings={DEFAULT_SETTINGS} onSave={save} />);
  fireEvent.click(screen.getByText('映像レビューのフラグを有効にする'));
  fireEvent.click(screen.getByText('フラグを追加'));
  fireEvent.change(screen.getByLabelText('フラグ名'), {
    target: { value: 'Review' },
  });
  const key = screen.getByRole('button', { name: 'ホットキーを設定' });
  fireEvent.click(key);
  fireEvent.keyDown(key, { key: 'J', code: 'KeyJ', shiftKey: true });
  fireEvent.click(screen.getByText('変更を保存'));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      ...DEFAULT_SETTINGS,
      reviewFlags: {
        enabled: true,
        flags: [{ name: 'Review', key: 'Shift+J' }],
      },
    }),
  );
});
it('rejects duplicate bindings and workspace conflicts', () => {
  const value = {
    enabled: true,
    flags: [
      { name: 'First', key: 'J' },
      { name: 'Second', key: 'j' },
      { name: 'Third', key: 'Space' },
    ],
  };
  expect(
    flagSettingIssues(value, DEFAULT_SETTINGS.hotkeys).every(Boolean),
  ).toBe(true);
});
