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
    const { onChange, onNumberChange } = useButtonPropertiesEditorController({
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
        onChange={onChange}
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
