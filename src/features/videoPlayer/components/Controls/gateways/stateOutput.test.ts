import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { resolveCodeWindowKeys } from '../../../app/codeWindowKeyBindings';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';

function open() {
  const data = Buffer.from(
    readFileSync(
      'electron/src/sportscodeWindow/state-text.synthetic.b64',
      'utf8',
    ),
    'base64',
  );
  return makeNativeDraft(data, 'Anonymous').layout;
}
function lookup(layout: CodeWindowLayout, id: string) {
  const b = layout.buttons.find((b) => b.scriptIdentifier === id);
  if (!b) throw Error(id);
  return b;
}
function snapshot(layout: CodeWindowLayout, ...active: string[]) {
  const ids = active.map((id) => lookup(layout, id).id);
  const p = resolveRecordingLayout(layout, ids);
  const label = lookup(p.layout!, 'confirm7');
  const shortcuts = resolveCodeWindowKeys(
    p.layout!.buttons.filter((b) => !p.unavailable.has(b.id)),
    [],
  );
  const keys = [...shortcuts.groups.values()]
    .flat()
    .filter((b) => b.id === label.id);
  return {
    label,
    keys,
    waiting: p.waiting.has(label.id),
    blocked: p.unavailable.has(label.id),
    p,
  };
}

it('binds the current output in either archive order and never persists a rendered name or writes on evaluation', () => {
  const original = open();
  const bytes = JSON.stringify(createCodeWindowFilePayload(original));
  const saved: unknown = JSON.parse(bytes);
  if (!isCodeWindowFilePayload(saved)) throw Error('invalid state file');
  const reversed = {
    ...saved.layout,
    buttons: [...saved.layout.buttons].reverse(),
  };
  for (const doc of [original, reversed]) {
    const empty = () =>
      expect(snapshot(doc)).toMatchObject({
        blocked: true,
        waiting: true,
        keys: [],
      });
    empty();
    expect(snapshot(doc, 'pilot')).toMatchObject({
      blocked: true,
      waiting: true,
      keys: [],
    });
    for (const [active, value] of [
      [['marker7'], 'Solo'],
      [['marker7', 'pilot'], 'Pair'],
      [['pilot', 'marker7'], 'Pair'],
      [['marker7'], 'Solo'],
    ] as const) {
      const result = snapshot(doc, ...active);
      expect(result.p.output.get(lookup(doc, 'flow7').id)).toBe(value);
      expect(result.keys).toHaveLength(1);
      expect(result.label).toMatchObject({
        type: 'label',
        labelValue: 'Review ' + value,
        name: value + ' phase',
      });
      expect(result.p.statuses.get(result.label.id)).toEqual({
        status: 'resolved',
        effects: {
          rename: 'Review ' + value,
          renameGroup: value + ' phase',
          stateDependent: true,
        },
      });
      expect(result.p.recordingRoutes).toBeUndefined();
    }
    empty();
  }
  expect(JSON.stringify(createCodeWindowFilePayload(original))).toBe(bytes);
  expect(JSON.stringify(createCodeWindowFilePayload(saved.layout))).toBe(bytes);
});

it('does not reuse a previous result or arm the key after an invalid edit or linked operand', () => {
  const doc = open();
  const source = lookup(doc, 'flow7');
  const dest = lookup(doc, 'confirm7');
  const valid = source.scriptSource!;
  const use = dest.scriptSource!;
  const active = () => snapshot(doc, 'marker7');
  const denied = () =>
    expect(active()).toMatchObject({ blocked: true, waiting: false, keys: [] });
  for (const bad of [
    valid + '\nUNKNOWN',
    valid.replace('SHOW $title', 'SHOW "Other"'),
    valid.replace('Solo', ''),
    valid.replace('SHOW $title', 'SHOW @"flow7"'),
    valid.replace('pilot', 'missing'),
    valid.replace('$peer=0', '$owner=1'),
    valid.replace('RENAME $title', 'RENAME "Value"'),
    valid
      .replace('AND $peer=0', 'OR $peer=0')
      .replace('$peer=1 AND', '$peer=0 AND'),
  ]) {
    expect(active().blocked).toBe(false);
    source.scriptSource = bad;
    denied();
    source.scriptSource = valid;
  }
  for (const bad of [
    use + '\nUNKNOWN',
    use + '\nSHOW @"flow7"',
    use + '\nRENAME "fixed"',
    use.replace('BUTTON "flow7"', 'BUTTON "unknown"'),
    use.replace('@"flow7"', '#"flow7"'),
    use.replace('@"flow7"', '@"confirm7"'),
    use.replace('Review ', 'x'.repeat(4096)),
  ]) {
    dest.scriptSource = bad;
    denied();
  }
  dest.scriptSource = use;
  const conflict = lookup(doc, 'zone1');
  conflict.scriptIdentifier = 'flow7';
  denied();
  conflict.scriptIdentifier = 'zone1';
  const link = doc.nativeDraft!.links[0];
  for (const id of ['flow7', 'confirm7', 'marker7', 'pilot']) {
    link.to = lookup(doc, id).nativeOrigin!.ref;
    denied();
  }
});
it('relays a complete dynamic SHOW without starting Codes or using local labels', () => {
  const doc = open();
  const consumer = lookup(doc, 'confirm7');
  const output = lookup(doc, 'flow7');
  const denied = () => expect(snapshot(doc, 'marker7').keys).toHaveLength(0);
  const original = consumer.nativeOrigin!;
  consumer.type = 'native';
  consumer.nativeOrigin = { ...original, kind: 0, role: 'code' };
  consumer.scriptSource = 'RENAME @"flow7"';
  denied();
  consumer.nativeOrigin = original;
  const saved = output.nativeOrigin;
  output.type = 'label';
  delete output.nativeOrigin;
  expect(snapshot(doc, 'marker7').blocked).toBe(true);
  output.type = 'native';
  output.nativeOrigin = saved;
  const another = lookup(doc, 'check4');
  another.scriptSource = 'SHOW @"flow7"';
  consumer.scriptSource = 'RENAME @"check4"';
  expect(snapshot(doc, 'marker7').label.labelValue).toBe('Solo');
  expect(snapshot(doc, 'pilot', 'marker7').label.labelValue).toBe('Pair');
  expect(snapshot(doc).waiting).toBe(true);
  another.scriptSource = 'SHOW @"confirm7"';
  denied();
  expect(snapshot(doc, 'marker7').blocked).toBe(true);
});
it('changes the stored IDs, key and text without depending on fixture-specific names or executing the output', () => {
  const doc = open();
  const source = lookup(doc, 'flow7');
  const dest = lookup(doc, 'confirm7');
  source.scriptIdentifier = 'alternative';
  source.scriptSource = source.scriptSource!.replace(
    '"Solo"',
    '"ADD LABEL $data"',
  );
  dest.scriptSource = dest.scriptSource!.replaceAll('flow7', 'alternative');
  dest.nativeOrigin!.shortcut = {
    keys: 'x',
    unmodifiedKeys: 'x',
    keyCode: 7,
    modifierFlags: 0,
  };
  const result = snapshot(doc, 'marker7');
  expect(result.keys).toHaveLength(1);
  expect(result.label.labelValue).toBe('Review ADD LABEL $data');
  expect(result.p.statuses.get(dest.id)).not.toHaveProperty(
    'effects.activationRules',
  );
});
it('does not hide invalid text in an idle branch or combine unrelated outputs', () => {
  const doc = open();
  const dest = lookup(doc, 'confirm7');
  const source = lookup(doc, 'flow7');
  doc.buttons.push({
    ...source,
    id: 'other',
    scriptIdentifier: 'second',
    nativeOrigin: { ...source.nativeOrigin!, ref: 4096 },
  });
  for (const rename of [
    'RENAME GROUP ""',
    'RENAME GROUP @"second"',
    'RENAME GROUP "\\bad" + @"flow7"',
  ]) {
    for (const script of [
      ['RENAME @"flow7"', rename],
      [rename, 'RENAME @"flow7"'],
    ]) {
      dest.scriptSource = script.join('\n');
      for (const active of [[], ['marker7']])
        expect(snapshot(doc, ...active)).toMatchObject({
          blocked: true,
          waiting: false,
          keys: [],
        });
    }
  }
});
