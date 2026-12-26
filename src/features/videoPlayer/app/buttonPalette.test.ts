import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { makeNativeDraft } from '../../../../electron/src/sportscodeWindow/nativeDraft';
import { applyPaint, buttonPalette } from './buttonPalette';
import type { CodeWindowLayout } from '../../../types/settings/coreTypes';

function read(name: string) {
  return makeNativeDraft(
    Buffer.from(
      readFileSync(
        'electron/src/sportscodeWindow/' + name + '.synthetic.b64',
        'utf8',
      ),
      'base64',
    ),
    'Source',
  ).layout;
}
it('uses stored paint from the archive even for unknown roles, without transferring IDs or scripts', () => {
  const source = read('state-text');
  const before = JSON.stringify(source);
  const colors = buttonPalette(source);
  const item = colors.find((p) => p.color === '#009900')!;
  expect(item.size).toEqual({ width: 40, height: 24 });
  expect(buttonPalette(read('appearance'))).toEqual([]);
  const base = { name: 'Row', x: 10, y: 20, width: 90, height: 32 };
  const layout: CodeWindowLayout = {
    id: 'window',
    name: 'Original',
    canvasWidth: 300,
    canvasHeight: 100,
    buttons: [
      { ...base, id: 'a', type: 'action', hotkey: 'q', lagTimeSeconds: 3 },
      {
        ...base,
        x: 120,
        id: 'b',
        type: 'label',
        labelValue: 'Yes',
        scriptSource: 'RENAME "Test"',
      },
    ],
  };
  const next = applyPaint(layout, ['a', 'b'], item, true)!;
  expect(next.buttons).toEqual(
    layout.buttons.map((b) => ({
      ...b,
      color: '#009900',
      width: 40,
      height: 24,
    })),
  );
  expect(applyPaint(layout, ['a'], item, false)?.buttons[0]).toEqual({
    ...layout.buttons[0],
    color: '#009900',
  });
  expect(
    applyPaint({ ...layout, canvasWidth: 140 }, ['a', 'b'], item, true),
  ).toBeUndefined();
  expect(
    applyPaint(source, [source.buttons[0].id], item, false),
  ).toBeUndefined();
  expect(JSON.stringify(source)).toBe(before);
});
