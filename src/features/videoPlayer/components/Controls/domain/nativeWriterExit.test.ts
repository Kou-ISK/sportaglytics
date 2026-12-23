import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { isCodeWindowFilePayload } from '../gateways/codeWindowRuntimeFileGateway';
import { applyActivationLabels } from './activationLabels';
import { resolveRecordingLayout } from './nativeRecordingEdges';

function draft() {
  const bytes = Buffer.from(readFileSync(
    'electron/src/sportscodeWindow/writer-exit.synthetic.b64', 'utf8',
  ), 'base64');
  const doc: unknown = JSON.parse(JSON.stringify(makeNativeDraft(bytes, 'Synthetic')));
  if (!isCodeWindowFilePayload(doc)) throw Error('invalid working file');
  const { layout } = doc;
  const get = (key: string) => layout.buttons.find(b => b.scriptIdentifier === key)!;
  return { layout, get };
}

it('uses the authoritative session at press, not the earlier view or a previous write', () => {
  const { layout, get } = draft();
  for (const renamed of [false, true]) {
    if (renamed) {
      get('mark').name = 'Other';
      layout.buttons.reverse();
    }
    const snapshot = JSON.stringify(layout);
    const view = resolveRecordingLayout(layout, [get('hold').id]);
    expect([...view.unavailable]).toEqual([]);
    const writer = view.statuses.get(get('mark').id);
    if (writer?.status !== 'resolved' || !writer.effects.activationRules) throw Error('missing plan');
    expect(view.statuses.get(get('report').id)).toMatchObject({ effects: { rename:'Lead / source' } });
    for (let bits = 0; bits < 8; bits++) {
      const open = ['mark', ...['hold','session','source'].filter((_,i) => bits & (1 << i))];
      const sessions = Object.fromEntries(open.map(key => [key, {
        source:{scope:'A',buttonId:get(key).id}, teamName:'', startTime:1, leadTimeSeconds:0,
        lagTimeSeconds:0, activateTargets:[], activateTargetColors:{},
      }]));
      const { activationRules } = writer.effects;
      const apply = (values: Parameters<typeof applyActivationLabels>[0]) =>
        applyActivationLabels(values, 'A', 2, activationRules, () => true);
      const result = apply(sessions);
      if (bits !== 6) expect(result).toBe(sessions);
      else {
        for (const key of open) expect(result[key].trackedLabels).toEqual([
          {group:'From',name:'Lead',trackingId:'p1'},
          {group:'Ref',name:'source',trackingId:'p2'},
          {group:'',name:(renamed ? 'Other' : 'Mark') + ' / mark',trackingId:'p3'},
        ]);
        expect(apply(result)).toEqual(result);
      }
    }
    expect(JSON.stringify(layout)).toBe(snapshot);
  }
});

it.each(['cycle', 'opaque', 'duplicateName', 'duplicateId', 'lateExit', 'selfExit',
  'aliasCollision', 'badTail', 'missing', 'output', 'noId', 'mixed'])(
  'refuses an unverified program even behind an early EXIT (%s)', fault => {
    const { layout, get } = draft();
    const mark = get('mark'), source = get('source'), hold = get('hold');
    const edit = (a: string, b: string) => { mark.scriptSource = mark.scriptSource!.replace(a,b); };
    if (fault === 'cycle') source.scriptSource = source.scriptSource!.replace('"Entry"', 'BUTTON NAME "mark"');
    if (fault === 'opaque') layout.nativeDraft!.links.push({
      from: source.nativeOrigin!.ref, to: hold.nativeOrigin!.ref,
      ref: 1400, kind: 1, unresolved: false,
    });
    if (fault === 'duplicateName') hold.name = source.name;
    if (fault === 'duplicateId') hold.scriptIdentifier = source.scriptIdentifier;
    if (fault === 'lateExit') mark.scriptSource += '\nIF ($locked=1, EXIT)';
    if (fault === 'selfExit') edit('#"hold"', '#"mark"');
    if (fault === 'aliasCollision') edit('BUTTON "Lead"', 'BUTTON #"session"');
    if (fault === 'badTail') mark.scriptSource += '\nUNKNOWN';
    if (fault === 'missing') edit('#"hold"', '#"absent"');
    if (fault === 'output') edit('BUTTON NAME "source"', 'BUTTON "source"');
    if (fault === 'noId') {
      edit('BUTTON #"mark"', 'BUTTON "Mark"');
      mark.scriptSource = mark.scriptSource!.replaceAll('BUTTON #"mark"', 'BUTTON "Mark"');
      delete mark.scriptIdentifier;
    }
    if (fault === 'mixed') edit('$locked=1', '$locked=1 OR BUTTON #"session" STATE=0');
    for (const active of [[], [hold.id]]) {
      const view = resolveRecordingLayout(layout, active);
      expect(view.unavailable.has(mark.id)).toBe(true);
      expect(view.statuses.get(mark.id)).not.toHaveProperty('effects.activationRules');
    }
  },
);
