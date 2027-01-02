import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { resolveCodeWindowKeys } from '../../../app/codeWindowKeyBindings';
import { collectInstanceCounts } from '../domain/instanceCounts';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import { periodReadings } from '../domain/periodLabels';
import { measureLabels, type Scene } from '../domain/measureLabels';
import { createCodeWindowFilePayload, isCodeWindowFilePayload } from './codeWindowRuntimeFileGateway';

const open = () => makeNativeDraft(Buffer.from(readFileSync(
  'electron/src/sportscodeWindow/zone-labels.synthetic.b64', 'utf8',
), 'base64'), 'Synthetic').layout;
const inside = {group:'Side', name:'Inside'};
const mark = (startTime: number) => ({actionName:'Zone boundary', startTime, labels:[inside]});
const tick = (startTime: number) => ({actionName:'Zone tally', startTime});

function lookup(doc: ReturnType<typeof open>, key: string) {
  return doc.buttons.find(b => b.scriptIdentifier === key)!;
}

function current(doc: ReturnType<typeof open>, scenes: Scene[], ...active: string[]) {
  const view = resolveRecordingLayout(doc, active.map(key => lookup(doc,key).id), undefined, [], periodReadings(doc, scenes));
  const keys = resolveCodeWindowKeys(view.layout!.buttons.filter(b => !view.unavailable.has(b.id)), []);
  const label = [...keys.groups.values()].flat().find(b => b.id === lookup(doc,'zind').id);
  return label && [label.name, label.labelValue];
}

it('uses the latest marker including zero, counts ties and label occurrences, rebinds on cold open', () => {
  const doc = open();
  const saved = JSON.stringify(createCodeWindowFilePayload(doc));
  const rows = [tick(3), {...mark(2),labels:[inside,inside]}, tick(2), tick(1), mark(0)];
  expect(current(doc,[tick(14),mark(12),tick(5),mark(2),tick(8)],'left')).toEqual(['Inbound 2','2. Wing']);
  expect(current(doc,rows,'left')).toEqual(['Inbound 3','3. Wing']);
  expect(current(doc,rows,'right')).toEqual(['Outbound 0','3. Wing']);
  expect(current(doc,rows,'left','right')).toBeUndefined();
  expect(current(doc,rows)).toBeUndefined();
  expect(current(doc,[tick(2)],'left')).toBeUndefined();
  expect(current(doc,[tick(0),mark(0)],'left')).toEqual(['Inbound 1','2. Wing']);
  expect(current(doc,[...rows,tick(NaN)],'left')).toBeUndefined();
  expect(JSON.stringify(createCodeWindowFilePayload(doc))).toBe(saved);
  const copy = JSON.parse(saved);
  if (!isCodeWindowFilePayload(copy)) throw Error();
  lookup(copy.layout,'sector').name = '別の区画';
  expect(current(copy.layout,[mark(9)],'left')).toEqual(['Inbound 1','1. 別の区画']);
});

it('never guesses a phase, role, zone name, or partial script', () => {
  for (const key of ['zind','sector','display','left','right']) {
    const doc = open();
    doc.nativeDraft!.links.push({ref:9000,from:lookup(doc,key).nativeOrigin!.ref,
      to:lookup(doc,'step').nativeOrigin!.ref,kind:1,unresolved:false});
    expect(current(doc,[mark(1)],'left'),key).toBeUndefined();
  }
  const doc = open();
  const zone = lookup(doc,'zind'), original = zone.scriptSource!;
  for (const script of [original+'\nunknown', original.replace('>=','>'), original.replace('GROUP $kind','GROUP $tmp'),
    original.replace('LIMIT -1,1','LIMIT 0,1'), original.replace('$n =','$cut =')]) {
    zone.scriptSource = script;
    expect(current(doc,[mark(1)],'left'),script).toBeUndefined();
  }
  zone.scriptSource = original;
  lookup(doc,'display').scriptSource += '\nUNKNOWN';
  expect(current(doc,[mark(1)],'left')).toBeUndefined();
  const duplicate = open();
  lookup(duplicate,'step').scriptIdentifier = 'right';
  expect(current(duplicate,[mark(2)],'left')).toBeUndefined();
});

it('Report counts and returns only the matching row with both pairs, refuses ambiguous multiplicity', () => {
  const doc = open();
  const event = {actionName:'Inbound',labels:[inside,{group:'Inbound 1',name:'2. Wing'}]};
  const view = resolveRecordingLayout(doc);
  const query = view.reportOnly!.get(lookup(doc,'intersection').id)!;
  const rows = [event, {...event,actionName:'Outbound'}, {...event, labels:[inside]},
    {...event,labels:[inside,{group:'Outbound 0',name:'2. Wing'},{group:'Inbound 1',name:'Outside'}]}];
  const count = () => collectInstanceCounts(view, rows, {team1Name:'',team2Name:''},true)[0];
  expect(count()).toMatchObject({row:'Inbound',count:1,reportOnly:true});
  expect(measureLabels(rows.filter(row => row.actionName === 'Inbound'),query.tally!,true).evidence).toEqual([event]);
  event.labels.push(inside);
  expect(count().issue).toContain('重複');
  for (const flag of [true,'unreadable'] as const) {
    const old = open();
    lookup(old,'intersection').nativeOrigin!.scriptRegularExpression = flag;
    expect(resolveRecordingLayout(old).reportOnly?.size ?? 0).toBe(0);
  }
  lookup(doc,'intersection').scriptSource += '\nUNKNOWN';
  expect(resolveRecordingLayout(doc).reportOnly?.size ?? 0).toBe(0);
});
