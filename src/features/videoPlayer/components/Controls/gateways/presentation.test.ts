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
