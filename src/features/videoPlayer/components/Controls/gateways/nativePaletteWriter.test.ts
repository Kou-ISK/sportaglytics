import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { resolveCodeWindowKeys } from '../../../app/codeWindowKeyBindings';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import { linkedStateReads } from '../domain/linkedStateNotice';
import { createCodeWindowFilePayload, isCodeWindowFilePayload } from './codeWindowRuntimeFileGateway';

const open = () => makeNativeDraft(Buffer.from(readFileSync(
  'electron/src/sportscodeWindow/writer-palette.synthetic.b64', 'utf8',
), 'base64'), 'Synthetic').layout;
const find = (doc: CodeWindowLayout, id: string) =>
  doc.buttons.find(b => b.scriptIdentifier === id)!;
const bound = (run: ReturnType<typeof resolveRecordingLayout>, id: string) =>
  [...resolveCodeWindowKeys(run.layout!.buttons.filter(b => !run.unavailable.has(b.id)), [])
    .groups.values()].flat().some(b => b.id === id);

it('resolves independent names, writer states and palette IDs before and after editing a document', () => {
  for (const adjacent of [true, false]) {
    const doc = open();
    const target = find(doc, 'turn');
    const rows = target.scriptSource!.split('\n');
    if (adjacent) target.scriptSource = [rows[0],rows[1],'','',rows[3],rows[7],'',rows[4],rows[6],''].join('\r\n');
    const source = JSON.stringify(doc);
    const saved = JSON.parse(JSON.stringify(createCodeWindowFilePayload(doc)));
    if (!isCodeWindowFilePayload(saved)) throw Error('invalid recording document');
    find(saved.layout, 'northLabel').name = 'West';
    saved.layout.buttons.reverse();
    for (const layout of [doc, saved.layout]) {
      const a = find(layout, 'northRun').id, b = find(layout, 'southRun').id;
      const run = (active: string[], guard?: string) => resolveRecordingLayout(
        layout, active, undefined, guard ? [{ buttonId:target.id, guard }] : [],
      );
      expect(run([]).waiting.has(target.id)).toBe(true);
      expect(bound(run([a,b]),target.id)).toBe(false);
      for (const [active, name, color, guard] of [
        [a, layout === doc ? 'North' : 'West', 'rgb(255, 204, 0)', 'northRun'],
        [b, 'South', 'rgb(0, 51, 255)', 'southRun'],
      ]) {
        const view = run([active]);
        expect(bound(view, target.id)).toBe(true);
        expect(view.statuses.get(target.id)).toMatchObject({
          status:'resolved', effects:{rename:'View ' + name + '!', color, codeGuard:guard},
        });
        expect(find(view.layout!, 'turn')).toMatchObject({
          name:'View ' + name + '!', leadTimeSeconds:2, lagTimeSeconds:3,
          recordingMode:'single-click', extendOnRepeat:false,
        });
        expect(run([target.id, active === a ? b : a], guard).statuses.get(target.id))
          .toEqual(view.statuses.get(target.id));
      }
    }
    expect(JSON.stringify(doc)).toEqual(source);
  }
});

it('reports four reads without executing any linked state, even with a valid name and palette', () => {
  const doc = open();
  const first = find(doc, 'northRun'), second = find(doc, 'southRun'), target = find(doc, 'turn');
  doc.nativeDraft!.links.push({ref:420,from:first.nativeOrigin!.ref,to:second.nativeOrigin!.ref,
    kind:1,unresolved:false});
  for (const ids of [[],[first.id],[second.id]]) {
    const view = resolveRecordingLayout(doc,ids);
    expect(bound(view,target.id)).toBe(false);
    expect(view.waiting.has(target.id)).toBe(false);
    expect(linkedStateReads(doc,view.statuses).get(target.id)?.map(r=>r.line)).toEqual([4,5,7,8]);
  }
});

it.each(['opaqueName','scriptedName','unknownWriter','repeatedColor','wrongGuard',
  'missingColor','unsafeColor','missingName','ambiguousName','badTail','cycle','notAState'])(
  'rejects a partial program including the idle branch (%s)', fault => {
    const doc = open();
    const target = find(doc,'turn'), writer = find(doc,'northRun');
    const anchor = find(doc,'southLabel'), shade = find(doc,'blue');
    if (fault === 'opaqueName') doc.nativeDraft!.links.push({
      ref:420,from:anchor.nativeOrigin!.ref,to:shade.nativeOrigin!.ref,kind:0,unresolved:false,
    });
    if (fault === 'scriptedName') anchor.scriptSource='RENAME "Else"';
    if (fault === 'unknownWriter') writer.scriptSource+='\nUNKNOWN';
    if (fault === 'repeatedColor') target.scriptSource+='\n'+target.scriptSource!.split('\n')[7];
    if (fault === 'wrongGuard') target.scriptSource=target.scriptSource!.replace('STATE=1, BUTTON COLOR','STATE=0, BUTTON COLOR');
    if (fault === 'missingColor') delete shade.nativeOrigin!.appearance!.fill;
    if (fault === 'unsafeColor') shade.nativeOrigin!.appearance!.fill!.a=.5;
    if (fault === 'missingName') anchor.name='';
    if (fault === 'ambiguousName') anchor.scriptIdentifier='northLabel';
    if (fault === 'badTail') target.scriptSource+='\nUNKNOWN';
    if (fault === 'cycle') writer.scriptSource=writer.scriptSource!.replace('STATE=1,','STATE=1 AND BUTTON #"turn" STATE=1,');
    if (fault === 'notAState') target.scriptSource=target.scriptSource!.replaceAll('BUTTON #"southRun"', 'BUTTON #"southLabel"');
    const view = resolveRecordingLayout(doc,[writer.id]);
    expect(bound(view,target.id)).toBe(false);
    expect(view.waiting.has(target.id)).toBe(false);
    expect(view.statuses.get(target.id)?.status).toBe('blocked');
  });
