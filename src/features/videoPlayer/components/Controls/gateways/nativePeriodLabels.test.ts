import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { resolveCodeWindowKeys } from '../../../app/codeWindowKeyBindings';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import { periodReadings } from '../domain/periodLabels';
import type { Scene } from '../domain/measureLabels';
import { createCodeWindowFilePayload, isCodeWindowFilePayload } from './codeWindowRuntimeFileGateway';

function open() {
  return makeNativeDraft(Buffer.from(readFileSync(
    'electron/src/sportscodeWindow/period-labels.synthetic.b64', 'utf8',
  ), 'base64'), 'Synthetic').layout;
}

const boundary = (startTime: number) => ({actionName:'Boundary mark', startTime});
const pulse = (startTime: number) => ({actionName:'Pulse row', startTime});

function labels(layout: ReturnType<typeof open>, scenes?: Scene[]) {
  const view = resolveRecordingLayout(layout, [], undefined, [], periodReadings(layout, scenes));
  const keys = resolveCodeWindowKeys(view.layout!.buttons.filter(b => !view.unavailable.has(b.id)), []);
  return [...keys.groups.values()].flat().filter(b => b.type === 'label').map(b => b.labelValue).sort();
}

it('projects both complete timer label programs from just the current committed timeline', () => {
  const doc = open();
  const saved = JSON.stringify(createCodeWindowFilePayload(doc));
  expect(labels(doc, [pulse(1)])).toEqual([]);
  expect(labels(doc, [boundary(0)])).toEqual(['Opening 2']);
  expect(labels(doc, [boundary(2), pulse(1), pulse(3)])).toEqual(['Opening 4','Opening 4']);
  const scenes = [pulse(12), pulse(10), boundary(10), pulse(9), boundary(2), pulse(10)];
  expect(labels(doc, scenes)).toEqual(['Closing 22','Opening 6']);
  expect(labels(doc, [boundary(2), boundary(2)])).toEqual(['Opening 2','Opening 2']);
  expect(labels(doc, [boundary(2), boundary(10), pulse(10)])).toEqual(['Closing 21','Opening 3']);
  expect(labels(doc)).toEqual([]);
  expect(labels(doc, [...scenes, pulse(NaN)])).toEqual([]);
  expect(labels(doc, [...scenes, {actionName:'Boundary mark'}])).toEqual([]);
  expect(JSON.stringify(createCodeWindowFilePayload(doc))).toBe(saved);
  const copy = JSON.parse(saved);
  if (!isCodeWindowFilePayload(copy)) throw Error();
  const part = copy.layout.buttons.find(b => b.scriptIdentifier === 'part')!;
  part.scriptSource = part.scriptSource!.replace('Closing ', '後半 ').replace('21 +', '90 +');
  expect(labels(copy.layout, scenes)).toEqual(['Opening 6', '後半 91']);
  expect(labels(doc, scenes)).toEqual(['Closing 22','Opening 6']);
});

it('rejects an entire unverified program or link, leaving independent shortcuts available', () => {
  const doc = open();
  const button = doc.buttons.find(b => b.scriptIdentifier === 'part')!;
  const script = button.scriptSource!;
  for (const changed of [
    script + '\nUNKNOWN', script.replace('> $last', '>= $last'), script.replace('= $last', '> $last'),
    script.replace('LIMIT -1,-1', 'LIMIT -1,1'), script.replace('$steps = COUNT', '$begin = COUNT'),
    script.replace('$after)', '$other)'), script.replace('21 +', '9007199254740991 +'),
    script.replace('$last =', '$THIS_BUTTON ='), script.replace('2 +', '1.5 +'),
    script.replace('Boundary mark', 'x'), script.replace('$begin = $last', '$begin = $begin'),
  ]) {
    button.scriptSource = changed;
    expect(labels(doc, [boundary(2), boundary(4), pulse(5)]), changed).toEqual(['Opening 3']);
  }
  button.scriptSource = script;
  doc.nativeDraft!.links.push({ref:2000, from: doc.buttons[0].nativeOrigin!.ref,
    to:button.nativeOrigin!.ref, kind:1, unresolved:false});
  expect(labels(doc, [boundary(2), boundary(4), pulse(5)])).toEqual(['Opening 3']);
  doc.nativeDraft!.omittedScriptFields.push('unknown');
  expect(labels(doc, [boundary(2), boundary(4), pulse(5)])).toEqual([]);
});
