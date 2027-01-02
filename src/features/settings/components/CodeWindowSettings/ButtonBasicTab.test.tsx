// @vitest-environment jsdom
import React from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ButtonBasicTab } from './ButtonBasicTab';
import type { ButtonBasicTabProps } from './ButtonBasicTab.types';
import type { NativeButtonOrigin } from '../../../../types/settings/nativeDraft';

afterEach(cleanup);

function inspect(
  origin?: NativeButtonOrigin,
  type: 'native' | 'action' = 'native',
) {
  const onChange = vi.fn();
  const button: ButtonBasicTabProps['button'] = {
    id: 'control',
    name: 'Scrum',
    type,
    x: 0,
    y: 0,
    width: 100,
    height: 28,
    ...(origin && { nativeOrigin: origin }),
  };
  const view = render(
    <ButtonBasicTab
      button={button}
      availableActions={[]}
      availableLabelGroups={[]}
      nameInputRef={React.createRef<HTMLInputElement>()}
      onChange={onChange}
      onInsertPlaceholder={vi.fn()}
      onNumberChange={vi.fn()}
    />,
  );
  return { ...view, onChange };
}

const originalCode: NativeButtonOrigin = { ref: 2, kind: 0, role: 'code' };

describe('imported recording settings', () => {
  it('distinguishes a literal zero from disabled or missing observations without editing timing', () => {
    const { onChange } = inspect({
      ...originalCode,
      sourceTiming: {
        customLeadEnabled: true,
        customLeadSeconds: 0,
        lagEnabled: false,
        lagSeconds: 1,
      },
    });
    const region = screen.getByRole('region', { name: '取り込んだ録画設定' });
    expect(
      within(region)
        .getAllByRole('definition')
        .map((value) => value.textContent),
    ).toEqual(['0 秒', '無効', '不明']);
    expect(within(region).getByText(/原本から読み取った設定/)).toBeTruthy();
    expect(region.querySelector('input, button, select, textarea')).toBeNull();
    fireEvent.change(
      screen.getByRole('textbox', { name: 'ボタン名（自由入力）' }),
      { target: { value: 'Edited scrum' } },
    );
    expect(onChange.mock.calls).toEqual([['name', 'Edited scrum']]);
  });

  it('distinguishes a saved extension switch from an effective timer', () => {
    inspect({
      ...originalCode,
      sourceTiming: {
        customLeadEnabled: false,
        customLeadSeconds: 0,
        lagEnabled: false,
        lagSeconds: 1,
        lagReactive: true,
      },
    });
    const region = screen.getByRole('region', { name: '取り込んだ録画設定' });
    expect(
      within(region).getByText('自動終了が無効のため適用しない'),
    ).toBeTruthy();
  });

  it('reports missing flags or seconds without inventing source values', () => {
    inspect({
      ...originalCode,
      sourceTiming: {
        customLeadSeconds: 2,
        lagEnabled: true,
        lagReactive: true,
      },
    });
    const region = screen.getByRole('region', { name: '取り込んだ録画設定' });
    expect(
      within(region)
        .getAllByRole('definition')
        .map((value) => value.textContent),
    ).toEqual(['不明', '有効（秒数不明）', '有効']);
  });

  it('does not expose timing on legacy drafts without metadata, label buttons, or local actions', () => {
    const legacy = inspect(originalCode);
    expect(
      screen.queryByRole('region', { name: '取り込んだ録画設定' }),
    ).toBeNull();
    legacy.unmount();
    const label = inspect({
      ref: 2,
      kind: 1,
      role: 'label',
      sourceTiming: { lagEnabled: true, lagSeconds: 5 },
    });
    expect(
      screen.queryByRole('region', { name: '取り込んだ録画設定' }),
    ).toBeNull();
    label.unmount();
    const local = inspect(undefined, 'action');
    expect(
      screen.queryByRole('region', { name: '取り込んだ録画設定' }),
    ).toBeNull();
    fireEvent.click(screen.getByLabelText('1クリックで記録'));
    expect(local.onChange).toHaveBeenCalledWith(
      'recordingMode',
      'single-click',
    );
  });
});

it('submits fractional lead and lag through the real Inspector handlers', async () => {
  const { ButtonPropertiesEditor } =
    await import('./ButtonPropertiesEditorNew');
  const onUpdate = vi.fn();
  render(
    <ButtonPropertiesEditor
      button={{
        id: 'local',
        type: 'action',
        name: 'Event',
        x: 0,
        y: 0,
        width: 80,
        height: 40,
      }}
      onUpdate={onUpdate}
      onDelete={vi.fn()}
      availableActions={[]}
      availableLabelGroups={[]}
    />,
  );
  for (const [label, field, value] of [
    ['開始前に含める秒数', 'leadTimeSeconds', 0.5],
    ['終了後に含める秒数', 'lagTimeSeconds', 1.2],
  ] as const) {
    fireEvent.change(screen.getByLabelText(label), {
      target: { value: String(value) },
    });
    expect(onUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ [field]: value }),
    );
  }
});
