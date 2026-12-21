import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';

const open = () =>
  makeNativeDraft(
    Buffer.from(
      readFileSync('electron/src/sportscodeWindow/Play.synthetic.b64', 'utf8'),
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

it('reprojects the saved source, image selection, input roles and live styles without persisting transient layers', () => {
  const original = open();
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
