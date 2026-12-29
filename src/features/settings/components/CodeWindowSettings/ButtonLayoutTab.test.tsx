// @vitest-environment jsdom
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { CodeWindowButton } from '../../../../types/settings/coreTypes';
import { ButtonLayoutTab } from './ButtonLayoutTab';
import { useButtonPropertiesEditorController } from './hooks/useButtonPropertiesEditorController';

afterEach(cleanup);

it('clamps edited display geometry at each edge without altering native provenance', () => {
  const frame = { x: -5, y: -8, width: 27, height: 14 };
  const original: CodeWindowButton = {
    type: 'native',
    id: 'edge',
    name: '',
    x: 193.5,
    y: 92,
    width: 5,
    height: 6,
    nativeOrigin: { frame, kind: 2, role: 'unsupported', ref: 4 },
  };
  let changed = original;
  function TestEditor() {
    const [button, setButton] = useState(original);
    const { onUpdate, onNumberChange } = useButtonPropertiesEditorController({
      button,
      availableActions: [],
      availableLabelGroups: [],
      onDelete: () => {},
      onUpdate: (next) => {
        changed = next;
        setButton(next);
      },
    });
    return (
      <ButtonLayoutTab
        button={button}
        canvasWidth={200}
        canvasHeight={100}
        onNumberChange={onNumberChange}
        onUpdate={onUpdate}
      />
    );
  }
  render(<TestEditor />);
  const change = (name: string, value: string) =>
    fireEvent.change(screen.getByRole('spinbutton', { name }), {
      target: { value },
    });
  change('幅', '999');
  change('高さ', '999');
  expect(changed).toMatchObject({ width: 6.5, height: 8 });
  expect(changed.x + changed.width).toBe(200);
  expect(changed.y + changed.height).toBe(100);
  change('X', '-1');
  change('Y', '-1');
  expect(changed).toMatchObject({ x: 0, y: 0 });
  change('X', '201');
  change('Y', '101');
  expect(changed).toMatchObject({ x: 193.5, y: 92 });
  expect(changed.nativeOrigin?.frame).toBe(frame);
});

it('resizes in one update, pins the corner, and can restore the archived appearance independently', async () => {
  const { ButtonPropertiesEditor } =
    await import('./ButtonPropertiesEditorNew');
  const original: CodeWindowButton = {
    id: 'code',
    type: 'native',
    name: 'Code',
    x: 8,
    y: 4,
    width: 51,
    height: 11,
    nativeOrigin: {
      kind: 0,
      ref: 2,
      role: 'code',
      frameIsLocked: true,
      appearance: { showTitle: false, name: { fontSize: 19 } },
    },
  };
  const updates: CodeWindowButton[] = [];
  function Inspector() {
    const [button, setButton] = useState(original);
    return (
      <ButtonPropertiesEditor
        button={button}
        availableActions={[]}
        availableLabelGroups={[]}
        onDelete={() => {}}
        onUpdate={(b) => {
          updates.push(b);
          setButton(b);
        }}
      />
    );
  }
  render(<Inspector />);
  const click = (name: string) => fireEvent.click(screen.getByText(name));
  click('配置');
  expect(screen.getByLabelText('X').hasAttribute('disabled')).toBe(true);
  click('ワイド');
  expect(updates).toHaveLength(1);
  expect(updates[0]).toMatchObject({ width: 180, height: 40, x: 8, y: 4 });
  click('位置を固定');
  expect(screen.getByLabelText('X').hasAttribute('disabled')).toBe(false);
  click('スタイル');
  click('タイトルを表示');
  fireEvent.change(screen.getByLabelText('枠線の幅 (px)'), {
    target: { value: '3' },
  });
  expect(updates.at(-1)?.workingAppearance).toEqual({
    locked: false,
    showTitle: true,
    strokeWidth: 3,
  });
  click('外観を原本に戻す');
  expect(updates.at(-1)?.workingAppearance).toEqual({ locked: false });
  expect(updates.at(-1)?.nativeOrigin).toBe(original.nativeOrigin);
});
