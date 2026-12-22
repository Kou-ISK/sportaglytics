import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import { linkedStateReads } from '../domain/linkedStateNotice';
import { resolveCodeWindowKeys } from '../../../app/codeWindowKeyBindings';
import { createCodeWindowFilePayload, isCodeWindowFilePayload } from './codeWindowRuntimeFileGateway';

const open = () => makeNativeDraft(Buffer.from(readFileSync(
  'electron/src/sportscodeWindow/writer-data.synthetic.b64', 'utf8',
), 'base64'), 'Generated').layout;

function inspect(doc: ReturnType<typeof open>) {
  const lookup = (id: string) => doc.buttons.find(b => b.scriptIdentifier === id)!;
  const first = lookup('northRun'), second = lookup('southRun'), target = lookup('turn');
  const title = lookup('northLabel'), resting = lookup('southLabel'), swatch = lookup('gold');
  const project = (ids: string[]) => resolveRecordingLayout(doc, ids);
  return { first, second, target, title, resting, swatch, project };
}

it('reads names without executing the data source and preserves working edits across a cold load', () => {
  const source = open();
  const original = JSON.stringify(source);
  const copy = JSON.parse(JSON.stringify(createCodeWindowFilePayload(source)));
  if (!isCodeWindowFilePayload(copy)) throw Error();
  const edited = inspect(copy.layout);
  edited.title.name = 'East';
  edited.title.scriptSource = 'BUTTON COLOR (10, 20, 30, 40)';
  edited.resting.nativeOrigin!.kind = 900;
  copy.layout.buttons.reverse();
  for (const doc of [source, copy.layout]) {
    const { first, second, target, title, resting, swatch, project } = inspect(doc);
    const saved = JSON.stringify(doc);
    const name = doc === source ? 'North' : 'East';
    const view = project([first.id]);
    expect(view.statuses.get(target.id)).toMatchObject({status:'resolved', effects:{
      rename:'View ' + name + '!', color:'rgb(255, 204, 0)', codeGuard:'northRun',
    }});
    expect(project([second.id]).statuses.get(target.id)).toMatchObject({
      status:'resolved', effects:{rename:'View South!', color:'rgb(0, 51, 255)'},
    });
    expect(project([]).waiting.has(target.id)).toBe(true);
    expect(project([first.id,second.id]).unavailable.has(target.id)).toBe(true);
    const keys = [...resolveCodeWindowKeys(view.layout!.buttons.filter(b =>
      !view.unavailable.has(b.id)), []).groups.values()].flat().map(b => b.id);
    expect(keys.sort()).toEqual([first.id,second.id,target.id].sort());
    for (const b of [title,resting,swatch]) {
      expect(view.unavailable.has(b.id)).toBe(true);
      expect(view.layout!.buttons.find(btn => btn.id === b.id)?.type).toBe('native');
    }
    expect(JSON.stringify(doc)).toEqual(saved);
  }
  expect(JSON.stringify(source)).toEqual(original);
});

it('never derives a state from saved names or colors', () => {
  const doc = open();
  const { first, second, target, project } = inspect(doc);
  doc.nativeDraft!.links.push({ref: 2000, from:first.nativeOrigin!.ref, to:second.nativeOrigin!.ref,
    kind: 200, unresolved:false});
  const view = project([first.id]);
  expect(view.statuses.get(target.id)).toMatchObject({
    status:'blocked', issue:{line:4, identifier:'northRun'},
  });
  expect(linkedStateReads(doc,view.statuses).get(target.id)?.map(r => r.line)).toEqual([4,5,7,8]);
  expect(view.unavailable.has(target.id)).toBe(true);
});

it.each(['key','unreadable','linked','local','ambiguous','incomplete','script','partial',
  'dynamic','badColor','cycle','paintedSwatch','opacity','state','mixed','activate','unknownFill','timed','secondary','routing'])(
  'does not introduce input or permit an uncertain data source (%s)', fault => {
    const doc = open();
    const { first, target, title, resting, swatch, project } = inspect(doc);
    if (fault === 'key') resting.nativeOrigin!.shortcut = first.nativeOrigin!.shortcut;
    if (fault === 'unreadable') resting.nativeOrigin!.shortcutReadStatus = 'unreadable';
    if (fault === 'linked') doc.nativeDraft!.links.push({ref: 2100, from:resting.nativeOrigin!.ref,
      to:swatch.nativeOrigin!.ref, kind:9, unresolved:false});
    if (fault === 'local') doc.buttonLinks = [{id:'x',type:'activate',fromButtonId:title.id,toButtonId:resting.id}];
    if (fault === 'ambiguous') resting.scriptIdentifier = title.scriptIdentifier;
    if (fault === 'incomplete') doc.nativeDraft!.omittedScriptFields.push('other');
    if (fault === 'script') title.scriptSource += '\nRENAME "Later"';
    if (fault === 'partial') title.scriptSource += '\nUNKNOWN';
    if (fault === 'dynamic') title.scriptSource = 'IF (BUTTON #"northRun" STATE=1, BUTTON COLOR #"gold")';
    if (fault === 'badColor') title.scriptSource = 'BUTTON COLOR (100, 0, 200)';
    if (fault === 'cycle') title.scriptSource = 'BUTTON COLOR #"northLabel"';
    if (fault === 'paintedSwatch') swatch.scriptSource = 'BUTTON COLOR (50,0,0)';
    if (fault === 'secondary') swatch.nativeOrigin!.secondaryName = 'Group';
    if (fault === 'routing') swatch.nativeOrigin!.applyLabelBeforeDeactivations = true;
    if (fault === 'timed') swatch.nativeOrigin!.sourceTiming = { lagEnabled:true,lagSeconds:2 };
    if (fault === 'opacity') swatch.nativeOrigin!.appearance!.opacity = .5;
    if (fault === 'state') target.scriptSource = target.scriptSource!.replaceAll('BUTTON #"southRun"', 'BUTTON #"southLabel"');
    if (fault === 'mixed') title.type = 'label';
    if (fault === 'unknownFill') doc.nativeDraft!.omittedButtonFields.push('m_backgroundColor.cw');
    const view = project(fault === 'activate' ? [first.id, title.id] : [first.id]);
    expect(view.unavailable.has(target.id)).toBe(true);
    expect(view.waiting.has(target.id)).toBe(false);
  });
