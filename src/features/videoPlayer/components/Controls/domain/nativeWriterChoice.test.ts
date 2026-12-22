import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { isCodeWindowFilePayload } from '../gateways/codeWindowRuntimeFileGateway';
import { applyActivationLabels } from './activationLabels';
import { resolveRecordingLayout } from './nativeRecordingEdges';

function draft() {
  const bytes = Buffer.from(readFileSync(
    'electron/src/sportscodeWindow/writer-choice.synthetic.b64', 'utf8',
  ), 'base64');
  const doc: unknown = JSON.parse(JSON.stringify(makeNativeDraft(bytes, 'Synthetic')));
  if (!isCodeWindowFilePayload(doc)) throw Error('invalid working file');
  const { layout } = doc;
  const get = (key: string) => layout.buttons.find(b => b.scriptIdentifier === key)!;
  return { layout, get };
}

it.each(['OR','AND'])('selects at press, gates subsequent effects with %s, keeps each first value', op => {
  const { layout, get } = draft();
  const writer = get('write'), manual = get('manual');
  writer.scriptSource = writer.scriptSource!.replace(' OR ', ' '+op+' ');
  const snapshot = JSON.stringify(layout);
  for (let bits = 0; bits < 8; bits++) {
    const open = ['write', ...['hold','run','side'].filter((_,i) => bits & (1 << i))];
    const view = resolveRecordingLayout(layout, open.map(key => get(key).id));
    expect([...view.unavailable]).toEqual([]);
    const status = view.statuses.get(writer.id);
    if (status?.status !== 'resolved' || !status.effects.activationRules) throw Error('missing plan');
    const name = bits & 4 ? 'Wide, left' : 'Inside';
    expect(view.statuses.get(manual.id)).toMatchObject({
      effects: { rename: name, renameGroup: bits & 4 ? 'Review wide' : 'Review narrow' },
    });
    const { activationRules } = status.effects;
    const sessions = Object.fromEntries([...open, 'other'].map(key => [key, {
      source:{scope:key === 'other' ? 'B' : 'A',buttonId:get(key === 'other' ? 'hold' : key).id},
      teamName:'', startTime:1, leadTimeSeconds:0,
      lagTimeSeconds:0, activateTargets:[], activateTargetColors:{},
    }]));
    const apply = (values: Parameters<typeof applyActivationLabels>[0]) =>
      applyActivationLabels(values, 'A', 2, activationRules, () => true);
    const result = apply(sessions);
    const skip = op === 'OR' ? (bits & 3) !== 2 : (bits & 3) === 1;
    expect(result.other).toBe(sessions.other);
    if (skip) expect(result).toBe(sessions);
    else {
      for (const key of open) expect(result[key].trackedLabels).toEqual([
        {group:'Observed', name, trackingId:'one'},
      ]);
      expect(apply(result)).toEqual(result);
    }
  }
  expect(JSON.stringify(layout)).toBe(snapshot);
});

it.each(['opaque', 'ambiguous', 'unresolved', 'differentSlot', 'lateExit', 'unsupported',
  'mixed', 'shadow', 'overflow', 'self', 'ambiguousName', 'extraCommand', 'manualUnused',
  'badGroup','manualBadGroup','manualBlank', 'manualUnknown', 'manualShadow'])('does not grant partial effects for %s', fault => {
  const { layout, get } = draft();
  const writer = get('write'), side = get('side'), hold = get('hold');
  const target = fault.startsWith('manual') ? get('manual') : writer;
  const edit = (a:string, b:string) => { target.scriptSource = target.scriptSource!.replace(a,b); };
  if (fault === 'badGroup' || fault === 'manualBadGroup') {
    target.scriptSource = target.scriptSource!.replaceAll(target === writer ? '$kind' : '$tag', '$rename');
    edit('$rename="Wide', '$rename GROUP="Wide');
  }
  if (fault === 'opaque') layout.nativeDraft!.links.push({
    from: side.nativeOrigin!.ref, to: hold.nativeOrigin!.ref, ref: 1400, kind: 1, unresolved: false,
  });
  if (fault === 'ambiguous') hold.scriptIdentifier = side.scriptIdentifier;
  if (fault === 'ambiguousName') hold.name = get('run').name;
  if (fault === 'unresolved') edit('"Phase run"', '"missing"');
  if (fault === 'differentSlot') edit('$kind="Inside"', '$other="Inside"');
  if (fault === 'lateExit') writer.scriptSource += '\nIF ($state=0, EXIT)';
  if (fault === 'unsupported') writer.scriptSource += '\nUNKNOWN';
  if (fault === 'mixed') edit(', EXIT', ' AND BUTTON #"side" STATE=1, EXIT');
  if (fault === 'shadow') edit('IF ($state', '$KIND="Start"\nIF ($state');
  if (fault === 'overflow') edit('IF (BUTTON #"hold"', 'IF (' + 'BUTTON #"hold" STATE=1 OR '.repeat(32)+'BUTTON #"hold"');
  if (fault === 'self') edit('"hold"', '"write"');
  if (fault === 'extraCommand') edit('"Inside")', '"Inside", EXIT)');
  if (fault === 'manualUnused') edit('RENAME $tag', 'RENAME "default"');
  if (fault === 'manualBlank') edit('"Inside"', '""');
  if (fault === 'manualUnknown') edit('"Inside"', 'UNKNOWN');
  if (fault === 'manualShadow') edit('RENAME $tag', '$tag="Old"\nRENAME $tag');
  for (const active of [[], [side.id]]) {
    const view = resolveRecordingLayout(layout, active);
    expect(view.unavailable.has(target.id)).toBe(true);
    expect(view.statuses.get(target.id)).not.toHaveProperty('effects.activationRules');
  }
});
