import { describe, it, expect } from 'vitest';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import { describeScriptBlock, resolveScriptedLayout } from './scriptedLayout';

const button = (
  id: string,
  fields: Partial<CodeWindowButton> = {},
): CodeWindowButton => ({
  id,
  name: id,
  type: 'action',
  x: 0,
  y: 0,
  height: 32,
  width: 80,
  ...fields,
});
const layout = (...buttons: CodeWindowButton[]): CodeWindowLayout => ({
  id: 'code-window',
  name: 'Example',
  canvasHeight: 300,
  canvasWidth: 480,
  buttons,
});

describe('Code Window coding projection', () => {
  it('preserves plain windows by identity', () => {
    const raw = layout(button('test'));
    expect(resolveScriptedLayout(raw).layout).toBe(raw);
  });

  it('resolves a fresh edit without persisting script output; keeps the label group', () => {
    const anchor = button('base', { name: 'Old', scriptIdentifier: 'team-a' });
    const code = button('scrum', {
      scriptSource: 'RENAME #"team-a" + " Scrum"\nSHOW "Ready"',
    });
    const label = button('outcome', {
      name: 'Group',
      type: 'label',
      labelValue: 'Fallback',
      scriptSource: 'RENAME #"team-a"',
    });
    const raw = layout(anchor, code, label);
    const result = resolveScriptedLayout(raw);
    expect(result.layout?.buttons).toMatchObject([
      { id: 'base', name: 'Old' },
      { id: 'scrum', name: 'Old Scrum' },
      { id: 'outcome', name: 'Group', labelValue: 'Old' },
    ]);
    expect(result.output.get('scrum')).toBe('Ready');
    expect(raw.buttons[1].name).toBe('scrum');
    expect(
      resolveScriptedLayout(layout({ ...anchor, name: 'New' }, code, label))
        .layout?.buttons[1].name,
    ).toBe('New Scrum');
  });

  it('blocks invalid buttons and their links, never substituting old names for coding', () => {
    const raw = layout(
      button('base'),
      button('invalid', { scriptSource: 'RENAME #"missing"' }),
      button('blank', { scriptSource: 'RENAME " "' }),
    );
    raw.buttonLinks = [
      {
        id: 'L1',
        fromButtonId: 'base',
        toButtonId: 'invalid',
        type: 'activate',
      },
    ];
    const result = resolveScriptedLayout(raw);
    expect(result.unavailable).toEqual(new Set(['invalid', 'blank']));
    expect(result.layout?.buttonLinks).toEqual([]);
    expect(describeScriptBlock(result, 'invalid')).toContain(
      '1行目：参照先のボタンIDがありません',
    );
    expect(describeScriptBlock(result, 'blank')).toContain('名前が空です');
    expect(raw.buttonLinks).toHaveLength(1);
  });
});
