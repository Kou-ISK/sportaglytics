import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';

const open = (prefix = '') =>
  makeNativeDraft(
    Buffer.from(
      readFileSync('electron/src/sportscodeWindow/' + prefix + 'Play.synthetic.b64', 'utf8'),
      'base64',
    ),
    'Neutral',
  ).layout;
const button = (doc: CodeWindowLayout, key: string) =>
  doc.buttons.find((b) => b.scriptIdentifier === key)!;
const restore = (doc: CodeWindowLayout) => {
  const file: unknown = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(doc)),
  );
  if (!isCodeWindowFilePayload(file)) throw Error('bad working copy');
  return file.layout;
};
function show(model: ReturnType<typeof resolveRecordingLayout>, key: string) {
  const id = button(model.layout!, key).id;
  const state = model.statuses.get(id);
  return state?.status === 'resolved' ? state.effects.presentation : undefined;
}

it.each(['', 'versioned-'])('%sreprojects the saved source, image selection, input roles and live styles without persisting transient layers', (prefix) => {
  const original = open(prefix);
  const before = structuredClone(original);
  for (const doc of [original, restore(original)]) {
    const snapshot = structuredClone(doc);
    const code = button(doc, 'start');
    for (const active of [false, true, false]) {
      const model = resolveRecordingLayout(doc, active ? [code.id] : []);
      expect(show(model, 'art0')).toEqual({ layer: 'front', opacity: 1 });
      expect(show(model, 'art1')).toEqual({ layer: 'back', opacity: 0 });
      for (const key of ['art0', 'art1']) {
        const b = button(model.layout!, key);
        expect(b.type).toBe('native');
        expect(model.unavailable.has(b.id)).toBe(true);
        expect(b.nativeOrigin?.appearance?.image).toBeDefined();
      }
      const signal = button(model.layout!, 'signal');
      expect(model.unavailable.has(signal.id)).toBe(false);
      expect(signal).toMatchObject({
        type: 'label',
        name: 'Review',
        labelValue: 'Confirm',
      });
      expect(show(model, 'signal')).toEqual(
        active
          ? {
              layer: 'front',
              opacity: 1,
              titleColor: 'rgb(255, 0, 0)',
              color: 'rgba(0, 255, 0, 0.5)',
              outputColor: 'rgb(0, 0, 255)',
              output: 'OK signal',
            }
          : { layer: 'back', opacity: 0.4 },
      );
    }
    expect(doc).toEqual(snapshot);
  }
  const copy = restore(original);
  button(copy, 'start').name = 'Different';
  const switched = resolveRecordingLayout(restore(copy));
  expect(show(switched, 'art0')).toEqual({ layer: 'back', opacity: 0 });
  expect(show(switched, 'art1')).toEqual({ layer: 'front', opacity: 1 });
  expect(original).toEqual(before);
});
it('never turns image metadata, an assigned unknown kind or an unresolved numeric link into an action', () => {
  for (const edit of ['input', 'link', 'script', 'source', 'missing']) {
    const doc = open();
    const image = button(doc, 'art0');
    const code = button(doc, 'start');
    if (edit === 'input')
      image.nativeOrigin!.shortcut = code.nativeOrigin!.shortcut;
    if (edit === 'link')
      doc.nativeDraft!.links.push({
        ref: 800,
        from: code.nativeOrigin!.ref,
        to: image.nativeOrigin!.ref,
        kind: 1,
        unresolved: false,
      });
    if (edit === 'script') image.scriptSource += '\nPUSH BUTTON DOWN "start"';
    if (edit === 'source') code.scriptSource = 'RENAME "Other"';
    if (edit === 'missing')
      doc.nativeDraft!.omittedScriptFields.push('unknown');
    const model = resolveRecordingLayout(doc);
    expect(show(model, 'art0'), edit).toBeUndefined();
    expect(model.unavailable.has(image.id)).toBe(true);
    if (edit === 'link' || edit === 'missing')
      expect(model.unavailable.has(button(doc, 'signal').id)).toBe(true);
  }
});

it('recomputes both label fields, state guards and feedback from one saved archive on every transition', () => {
  const source = open();
  const bytes = JSON.stringify(source);
  for (const draft of [source, restore(source)]) {
    const item = button(draft, 'contextual');
    const drive = button(draft, 'start').id;
    const other = button(draft, 'break').id;
    for (const active of [
      [],
      [other],
      [drive, other],
      [drive],
      [],
      [drive],
      [other, drive],
      [other],
      [],
    ]) {
      const model = resolveRecordingLayout(draft, active);
      const ready = active.length === 1 && active[0] === drive;
      expect(model.waiting.has(item.id)).toBe(!ready);
      expect(model.unavailable.has(item.id)).toBe(!ready);
      expect(show(model, 'contextual')).toMatchObject({
        layer: ready ? 'front' : 'back',
        opacity: active.length ? 1 : 0.25,
      });
      const view = button(model.layout!, 'contextual');
      if (ready) {
        expect(view).toMatchObject({
          type: 'label',
          name: 'Decision',
          labelValue: 'Context Entry',
        });
        expect(show(model, 'contextual')?.output).toBe('Context Entry');
      } else {
        expect(view.type).toBe('native');
        expect(show(model, 'contextual')?.output).toBeUndefined();
      }
    }
  }
  const copy = restore(source);
  button(copy, 'section').name = 'Different';
  button(copy, 'text').scriptSource = 'SHOW "A+B"';
  const next = resolveRecordingLayout(restore(copy), [
    button(copy, 'start').id,
  ]);
  expect(button(next.layout!, 'contextual').labelValue).toBe('Different A+B');
  expect(show(next, 'contextual')?.output).toBe('Different A+B');
  expect(JSON.stringify(source)).toBe(bytes);
});

it('binds immutable ID, output and verified activation-label state, without reusing stale names', () => {
  const doc = open();
  const code = button(doc, 'start');
  code.scriptSource =
    '$v="Ready"\nIF(BUTTON #"start" STATE=1, ADD LABEL "G":$v WITH ID "g1")';
  const label = button(doc, 'contextual');
  label.scriptSource = [
    '$out=CODE "Total"',
    '$id=CODE ID "Total"',
    'IF (BUTTON #"start" STATE=1, RENAME $out + " / " + $id, RENAME "Other")',
    'IF (BUTTON #"start" STATE=1, RENAME GROUP "A", RENAME GROUP "B")',
    'SHOW "Choice " + $BUTTON_ID',
    'TEXT COLOR (100,0,0)',
  ].join('\n');
  for (const ids of [[], [code.id], []]) {
    const resolved = resolveRecordingLayout(doc, ids);
    expect(button(resolved.layout!, 'contextual')).toMatchObject({
      type: 'label',
      labelValue: ids.length ? 'Entry / text' : 'Other',
      name: ids.length ? 'A' : 'B',
    });
  }
  code.scriptSource += '\nUNKNOWN';
  expect(resolveRecordingLayout(doc).unavailable.has(label.id)).toBe(true);
});

it('blocks every branch on foreign links, incomplete fields, unstable or duplicate inputs, cycles and unbound output', () => {
  for (const damage of [
    'link',
    'unread',
    'collision',
    'name',
    'loop',
    'output',
    'peer',
    'role',
  ]) {
    const doc = open();
    const label = button(doc, 'contextual');
    const drive = button(doc, 'start');
    const stop = button(doc, 'break');
    if (damage === 'link')
      doc.nativeDraft!.links.push({
        ref: 901,
        kind: 1,
        from: drive.nativeOrigin!.ref,
        to: stop.nativeOrigin!.ref,
        unresolved: false,
      });
    if (damage === 'unread') doc.nativeDraft!.omittedLinkFields.push('unknown');
    if (damage === 'collision') button(doc, 'mark').scriptIdentifier = 'start';
    if (damage === 'name') button(doc, 'mark').name = stop.name;
    if (damage === 'loop')
      button(doc, 'text').scriptSource = 'SHOW @"contextual"';
    if (damage === 'output')
      button(doc, 'text').scriptSource = 'SHOW "OK"\nUNKNOWN';
    if (damage === 'peer') stop.scriptSource = 'UNKNOWN';
    if (damage === 'role') label.nativeOrigin = drive.nativeOrigin;
    for (const active of [[], [drive.id]]) {
      const model = resolveRecordingLayout(doc, active);
      expect(model.unavailable.has(label.id), damage).toBe(true);
      expect(show(model, 'contextual'), damage).toBeUndefined();
    }
  }
});

it('keeps unclassified pictures out of the record even as the unselected operand of a closed branch', () => {
  const doc = open();
  const art = button(doc, 'art0');
  delete art.scriptSource;
  const label = button(doc, 'contextual');
  const drive = button(doc, 'start');
  label.scriptSource =
    'MOVE BUTTON FRONT\nIF (BUTTON #"start" STATE=1, RENAME "Approved", RENAME #"art0")';
  for (const active of [[], [drive.id]]) {
    expect(resolveRecordingLayout(doc, active).unavailable.has(label.id)).toBe(
      true,
    );
  }
  label.scriptSource = '$ref=#"art0"\nIF ($ref="Art 0", MOVE BUTTON FRONT)';
  expect(show(resolveRecordingLayout(doc), 'contextual')?.layer).toBe('front');
});

it('uses current relay output for composed writes across edit, reorder, restart, stop and invalidation', () => {
  const source = open();
  const original = JSON.stringify(source);
  for (const ref of ['CODE "Result"', 'BUTTON "relay"', '@"relay"']) {
    const doc = restore(source);
    const label = button(doc, 'mark');
    const row = button(doc, 'start');
    const flow = button(doc, 'flow');
    label.scriptSource = label.scriptSource!.replace('CODE "Result"', ref);
    flow.scriptSource = flow.scriptSource!.replace('"Fast"', '"A + B"');
    doc.buttons.reverse();
    const read = (on: boolean) =>
      resolveRecordingLayout(restore(doc), on ? [row.id] : []);
    for (const on of [false, true, false, true]) {
      const view = read(on);
      expect(view.waiting.has(label.id)).toBe(!on);
      expect(view.unavailable.has(label.id)).toBe(!on);
      if (on) {
        expect(show(view, 'mark')).toMatchObject({
          output: 'A + B phase',
          color: 'rgb(0, 204, 102)',
        });
        expect(button(view.layout!, 'mark').labelValue).toBe(
          'Local A + B phase',
        );
      }
    }
    flow.scriptSource = flow.scriptSource!.replace('"A + B"', '"New"');
    expect(button(read(true).layout!, 'mark').labelValue).toBe(
      'Local New phase',
    );
    const relay = button(doc, 'relay');
    relay.scriptSource = 'SHOW @"mark"';
    expect(read(true).unavailable.has(label.id)).toBe(true);
    expect(read(false).waiting.has(label.id)).toBe(false);
  }
  expect(JSON.stringify(source)).toBe(original);
});

it('rejects an invalid swatch, unreachable unknown output, conflicting temporary or stale read as a unit', () => {
  for (const change of [
    'palette',
    'unknown',
    'reassign',
    'self',
    'stale',
    'nested',
    'duplicate',
    'write',
    'cycle',
  ]) {
    const doc = open(),
      tag = button(doc, 'mark');
    const program = tag.scriptSource!;
    const drive = button(doc, 'start');
    if (change === 'palette')
      button(doc, 'section').scriptSource = 'SHOW "untrusted"';
    if (change === 'unknown')
      tag.scriptSource = program.replace(
        'SHOW $note)',
        'SHOW $note, SHOW @"missing")',
      );
    if (change === 'reassign')
      tag.scriptSource = program.replace(
        'IF ($on=1, MOVE',
        'IF ($on=0,$note="again")\nIF ($on=1, MOVE',
      );
    if (change === 'self')
      tag.scriptSource = program.replace('CODE "Result"', '$note + "bad"');
    if (change === 'stale')
      tag.scriptSource = program.replace('$note = ""', '$note = "prior"');
    if (change === 'nested')
      tag.scriptSource = program.replace(
        'SHOW $note)',
        'IF ($on=1,SHOW $note,RENAME $note))',
      );
    if (change === 'duplicate') tag.scriptSource += '\nIF ($on=1,SHOW $note)';
    if (change === 'write') tag.scriptSource += '\nIF ($on=1,PUSH BUTTON UP)';
    if (change === 'cycle')
      tag.scriptSource = program.replace('CODE "Result"', '@"mark"');
    for (const active of [[], [drive.id]]) {
      const model = resolveRecordingLayout(doc, active);
      expect(model.statuses.get(tag.id)?.status, change).toBe('blocked');
      expect(model.unavailable.has(tag.id), change).toBe(true);
    }
  }
});

it('selects only disjoint changes of the same label, group and style, independent of line order', () => {
  const source = open();
  const a = button(source, 'start').id,
    b = button(source, 'break').id;
  const label = button(source, 'contextual');
  const rows = [
    'IF ($a=0, EXIT)',
    'IF ($b=0, RENAME "Left")',
    'IF (BUTTON "Timeout" STATE=1, RENAME "Right")',
    'IF ($b=0, RENAME GROUP "Side")',
    'IF ($b=1, RENAME GROUP "Restart")',
    'IF ($a=1 AND $b=0, BUTTON OPACITY 80)',
    'IF ($b=1, BUTTON OPACITY 60)',
    'IF ($b=0, SHOW "L")',
    'IF ($b=1, SHOW "R")',
  ];
  const program = (body: string[]) =>
    ['$a=BUTTON #"start" STATE', '$b=BUTTON #"break" STATE', ...body].join(
      '\n',
    );
  for (const order of [rows, [rows[0], ...rows.slice(1).reverse()]]) {
    label.scriptSource = program(order);
    const copy = restore(source);
    for (const ids of [[a], [a, b], [b, a], [b], [], [a]]) {
      const view = resolveRecordingLayout(copy, ids);
      const on = ids.includes(a),
        other = ids.includes(b);
      expect(view.waiting.has(label.id)).toBe(!on);
      if (!on) {
        expect(view.unavailable.has(label.id)).toBe(true);
        expect(show(view, 'contextual')?.output).toBeUndefined();
        continue;
      }
      expect(button(view.layout!, 'contextual')).toMatchObject({
        labelValue: other ? 'Right' : 'Left',
        name: other ? 'Restart' : 'Side',
      });
      expect(show(view, 'contextual')).toMatchObject({
        output: other ? 'R' : 'L',
        opacity: other ? 0.6 : 0.8,
      });
    }
  }
  for (const bad of [
    program(rows).replace('"Timeout" STATE=1', '"Timeout" STATE=0'),
    program(rows).replace('$a=1 AND', '$a=1 OR'),
    program(rows).replace('"Right"', '@"missing"'),
    program(rows) + '\nUNKNOWN',
    program(rows) + '\nIF ($a=1, SHOW "third")',
    program([...rows.slice(1, 3), rows[0], ...rows.slice(3)]),
  ]) {
    label.scriptSource = bad;
    for (const ids of [[a], [a, b], []])
      expect(
        resolveRecordingLayout(restore(source), ids).statuses.get(label.id)
          ?.status,
        bad,
      ).toBe('blocked');
  }
});
