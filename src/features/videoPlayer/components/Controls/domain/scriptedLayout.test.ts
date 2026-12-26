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

it('treats native controls as inert reference data while allowing names of plain anchors', () => {
  const anchor = button('anchor', {
    type: 'native',
    name: 'Metro',
    hotkey: 'A',
    showHotkey: true,
    scriptIdentifier: 'team-a',
  });
  const nativeScript = button('script', {
    type: 'native',
    name: 'Untouched',
    scriptIdentifier: 'script-id',
    scriptSource: 'RENAME "Must not execute"\nSHOW "Must not display"',
  });
  const valid = button('regular', { scriptSource: 'RENAME #"team-a"' });
  const blocked = button('blocked', { scriptSource: 'RENAME #"script-id"' });
  const raw = layout(anchor, nativeScript, valid, blocked);
  raw.buttonLinks = [
    {
      id: 'native-link',
      fromButtonId: 'regular',
      toButtonId: 'anchor',
      type: 'activate',
    },
  ];
  const result = resolveScriptedLayout(raw);
  expect(result.layout?.buttons.map(({ name }) => name)).toEqual([
    'Metro',
    'Untouched',
    'Metro',
    'blocked',
  ]);
  expect(result.unavailable).toEqual(new Set(['anchor', 'script', 'blocked']));
  expect(result.statuses.get('blocked')).toMatchObject({
    status: 'blocked',
    issue: { code: 'scripted-dependency', line: 1, identifier: 'script-id' },
  });
  expect(describeScriptBlock(result, 'blocked')).toContain('ID:「script-id」');
  expect(result.output.size).toBe(0);
  expect(result.layout?.buttons[0].hotkey).toBeUndefined();
  expect(result.layout?.buttonLinks).toEqual([]);
  expect(raw.buttons[0].hotkey).toBe('A');
});

it('limits just the visible identifier and keeps complete IDs distinct', () => {
  const common = '🏉'.repeat(80);
  const full = common + 'A';
  const script = button('dependent', { scriptSource: `SHOW #"${full}"` });
  const anchor = button('anchor', {
    name: 'Away',
    scriptIdentifier: common + 'B',
  });
  const blocked = resolveScriptedLayout(layout(anchor, script));
  expect(describeScriptBlock(blocked, 'dependent')).toContain(
    `ID:「${common}…」`,
  );
  expect(blocked.output.has('dependent')).toBe(false);
  expect(
    resolveScriptedLayout(
      layout({ ...anchor, scriptIdentifier: full }, script),
    ).output.get('dependent'),
  ).toBe('Away');
});

it('uses the original assigned IDs and preserves unsupported source behaviour with a reason', () => {
  const event = { keys:'j', unmodifiedKeys:'j', keyCode:38, modifierFlags:0 };
  const source = (id: string, ref: number, patch: Partial<CodeWindowButton> = {}) =>
    button(id, { type:'native', nativeOrigin: { ref, kind:0, role:'code', shortcut:event }, ...patch });
  const raw: CodeWindowLayout = {
    ...layout(
      source('assigned', 1),
      source('unassigned', 2, {nativeOrigin:{ref:2,kind:0,role:'code'}}),
      source('unknown-script', 3, {scriptSource:'UNSUPPORTED COMMAND'}),
      source('linked', 4),
      source('timed', 5, {nativeOrigin:{ref:5,kind:0,role:'code',shortcut:event,sourceTiming:{customLeadEnabled:true,customLeadSeconds:3}}}),
    ),
    nativeDraft: {format:'sportscode-edit-only-v1', offsetX:0,offsetY:0,fallbackRefs:[],
      omittedWindowFields:[],omittedButtonFields:[],omittedScriptFields:[],omittedLinkFields:[],
      links:[{ref:9,from:4,to:2,kind:0,unresolved:false}]},
  };
  const before = structuredClone(raw);
  const result = resolveScriptedLayout(raw,true);
  expect(result.layout?.buttons[0]).toMatchObject({id:'assigned',type:'action'});
  expect(Array.from(result.unavailable)).toEqual(['unassigned','unknown-script','linked','timed']);
  expect(describeScriptBlock(result,'unknown-script')).toMatch(/スクリプト/);
  expect(describeScriptBlock(result,'linked')).toMatch(/リンク/);
  expect(describeScriptBlock(result,'timed')).toMatch(/時間設定/);
  expect(raw).toEqual(before);
});

it('enables clicks for known unassigned native code and label buttons without assigning a key', () => {
  const source = (
    id: string,
    ref: number,
    role: 'code' | 'label',
    fields: Partial<CodeWindowButton> = {},
  ) =>
    button(id, {
      type: 'native',
      nativeOrigin: {
        ref,
        kind: role === 'code' ? 0 : 1,
        role,
        secondaryName: 'Outcome',
      },
      ...fields,
    });
  const raw: CodeWindowLayout = {
    ...layout(
      source('Run', 1, 'code'),
      source('Won', 2, 'label'),
      source('Unknown', 3, 'code', { scriptSource: 'UNSUPPORTED' }),
      source('Timed', 4, 'code', {
        nativeOrigin: {
          ref: 4,
          kind: 0,
          role: 'code',
          sourceTiming: { lagEnabled: true, lagSeconds: 0 },
        },
      }),
    ),
    nativeDraft: {
      format: 'sportscode-edit-only-v1',
      offsetX: 0,
      offsetY: 0,
      fallbackRefs: [],
      links: [],
      omittedButtonFields: [],
      omittedScriptFields: [],
      omittedLinkFields: [],
      omittedWindowFields: [],
    },
  };
  const before = structuredClone(raw);
  const projected = resolveScriptedLayout(raw, true);
  expect(projected.layout?.buttons[0]).toMatchObject({
    id: 'Run',
    type: 'action',
  });
  expect(projected.layout?.buttons[1]).toMatchObject({
    id: 'Won',
    type: 'label',
    name: 'Outcome',
    labelValue: 'Won',
  });
  expect(projected.layout?.buttons.every((b) => !b.hotkey)).toBe(true);
  expect(describeScriptBlock(projected, 'Unknown')).toMatch(/スクリプト/);
  expect(describeScriptBlock(projected, 'Timed')).toMatch(/時間設定/);
  const timedWithKey = source('Timed key', 5, 'code', {
    nativeOrigin: {
      ref: 5, kind: 0, role: 'code',
      shortcut: { keys: 'j', unmodifiedKeys: 'j', keyCode: 38, modifierFlags: 0 },
      sourceTiming: { lagEnabled: true, lagSeconds: 0 },
    },
  });
  const timed = resolveScriptedLayout({ ...raw, buttons: [timedWithKey] }, true);
  expect(describeScriptBlock(timed, 'Timed key')).toMatch(/時間設定/);
  expect(raw).toEqual(before);
  const ambiguous = resolveScriptedLayout(
    {
      ...raw,
      nativeDraft: { ...raw.nativeDraft!, omittedButtonFields: ['m_hotkey'] },
    },
    true,
  );
  expect(describeScriptBlock(ambiguous, 'Run')).toMatch(
    /未割当か確認できません/,
  );
});

describe('recording state text is scoped to an unambiguous Code Window', () => {
  const x = button('left', { name: 'Same', scriptIdentifier: 'x' });
  const y = button('right', { name: 'Same', scriptIdentifier: 'y' });
  const label = (scriptSource: string, labelValue = 'Stored') =>
    button('result', { type: 'label', name: 'Old', labelValue, scriptSource });
  const guards = [
    'if (button #"x" state = 1, $a = "A")',
    "If (button #'y' state = 1, $a = 'B')",
  ];
  for (const lines of [guards, [...guards].reverse()]) {
    it('uses one true assignment in either order: ' + lines[0], () => {
      const raw = layout(
        x,
        y,
        label(['$a = ""', ...lines, 'RENAME $a', 'SHOW $a'].join('\n')),
      );
      for (const [id, name] of [
        ['left', 'A'],
        ['right', 'B'],
      ]) {
        const projection = resolveScriptedLayout(raw, true, [id]);
        expect(projection.output.get('result')).toBe(name);
        expect(projection.layout?.buttons[2]).toMatchObject({
          name: 'Old',
          labelValue: name,
        });
      }
      for (const ids of [[], ['left', 'right']]) {
        const projection = resolveScriptedLayout(raw, true, ids);
        expect(projection.unavailable.has('result')).toBe(true);
        expect(projection.output.has('result')).toBe(false);
      }
      expect(raw.buttons[2].labelValue).toBe('Stored');
    });
  }

  it('switches only the group when one condition matches a named label', () => {
    const program =
      'if (button #"x" state = 1, RENAME GROUP "FROM")\n' +
      'if (button #"y" state = 1, RENAME GROUP "TO")';
    const raw = layout(x, y, label(program));
    for (const [id, group] of [
      ['left', 'FROM'],
      ['right', 'TO'],
    ]) {
      expect(
        resolveScriptedLayout(raw, true, [id]).layout?.buttons[2],
      ).toMatchObject({ name: group, labelValue: 'Stored' });
    }
    for (const ids of [[], ['left', 'right']]) {
      expect(
        resolveScriptedLayout(raw, true, ids).unavailable.has('result'),
      ).toBe(true);
    }
    expect(
      resolveScriptedLayout(layout(x, y, label(program, '')), true, [
        'left',
      ]).unavailable.has('result'),
    ).toBe(true);
  });

  it('requires every OR reference even with a matching first term, and rejects uncertain roles', () => {
    const script =
      'If (button #\'x\' state = 1 or button #"y" state = 1, RENAME "SHOT")';
    for (const references of [
      [x],
      [x, y, { ...y, id: 'third' }],
      [x, { ...y, id: 'left' }],
      [x, { ...y, scriptSource: 'SHOW "unknown dependency"' }],
      [x, { ...label(''), id: 'wrong', scriptIdentifier: 'y' }],
    ]) {
      expect(
        resolveScriptedLayout(layout(...references, label(script)), true, [
          'left',
        ]).unavailable.has('result'),
      ).toBe(true);
    }
    for (const ids of [['left'], ['right'], ['left', 'right']]) {
      expect(
        resolveScriptedLayout(layout(x, y, label(script)), true, ids).layout
          ?.buttons[2].labelValue,
      ).toBe('SHOT');
    }
  });

  it('uses a stable authored name with conditional rename and group, rejects host expressions', () => {
    const base =
      '$name1 = BUTTON NAME "y"\nif (button #"x" state = 1, RENAME $name1)\n' +
      'if (button #"x" state = 1, RENAME GROUP "FROM")';
    expect(
      resolveScriptedLayout(layout(x, y, label(base)), true, ['left']).layout
        ?.buttons[2],
    ).toMatchObject({ name: 'FROM', labelValue: 'Same' });
    for (const script of [
      base + '\nRUN "other"',
      base.replace('= 1', '= 0'),
      base.replace('RENAME $name1', 'RENAME eval($name1)'),
      guards[0] + '\nRENAME $a',
    ]) {
      expect(
        resolveScriptedLayout(layout(x, y, label(script)), true, [
          'left',
        ]).unavailable.has('result'),
      ).toBe(true);
    }
  });
});

it('resolves local SHOW output as data with both spellings, independent of order and distinct from names', () => {
  const document = layout(
    button('consumer', {scriptSource: '$out = BUTTON "p1"\nRENAME $out\nSHOW @"p1"'}),
    button('name', {scriptSource: 'SHOW #"p1"'}),
    button('both', {scriptSource: 'SHOW #"p1" + " -> " + @"p1"'}),
    button('producer', {name:'Original title', scriptIdentifier:'p1', scriptSource: '$v = "Seen: " + #"p2"\nSHOW $v'}),
    button('static', {scriptIdentifier:'p2',name:'IF(MISSING) + @"p1"'}),
  );
  const projected = resolveScriptedLayout(document);
  const text = 'Seen: IF(MISSING) + @"p1"';
  expect(projected.output.get('name')).toBe('Original title');
  expect(projected.output.get('consumer')).toBe(text);
  expect(projected.output.get('both')).toBe('Original title -> ' + text);
  expect(projected.layout?.buttons[0].name).toBe(text);
  document.buttonLinks = [{ id: 'edge', fromButtonId:'static', toButtonId:'producer',type:'activate'}];
  expect(resolveScriptedLayout(document).unavailable.has('consumer')).toBe(true);
});
