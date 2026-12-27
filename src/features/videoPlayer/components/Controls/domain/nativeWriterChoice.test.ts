import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { isCodeWindowFilePayload } from '../gateways/codeWindowRuntimeFileGateway';
import { applyActivationLabels } from './activationLabels';
import { resolveRecordingLayout } from './nativeRecordingEdges';

function draft(fixture='writer-choice') {
  const bytes = Buffer.from(readFileSync(
    'electron/src/sportscodeWindow/'+fixture+'.synthetic.b64', 'utf8',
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

it.each(['AND','OR'])('partitions %s assignments and resolves the manual group independently',operator=>{
  const {layout,get}=draft('writer-branches');
  const writer=get('write');
  writer.scriptSource=writer.scriptSource!.replace(' OR ',' '+operator+' ');
  for(let bits=0;bits<4;bits++){
    const active=[get('run').id,writer.id];
    if(bits&1) active.push(get('side').id);
    if(bits&2) active.push(get('backup').id);
    const model=resolveRecordingLayout(layout,active);
    expect(model.statuses.get(get('manual').id)).toMatchObject({effects:{
      rename:bits?'Wide, left':'Inside',renameGroup:bits===1?'Review wide':'Review narrow'
    }});
    const result=model.statuses.get(writer.id);
    if(result?.status!=='resolved'|| !result.effects.activationRules) throw Error('missing rule');
    const eligible=result.effects.activationRules.filter(r=>r.requires?.every(term=>active.includes(term.buttonId)===term.recording));
    const wide=operator==='OR'?bits!==0:bits===3;
    expect(eligible.map(r=>r.label)).toEqual([{trackingId:'one',group:'Observed',name:wide?'Wide, left':'Inside'}]);
  }
});

it.each(['missing','mixed','tracking','cycle','unclassified'])('rejects the whole conditional writer on %s',fault=>{
  const {layout,get}=draft('writer-branches');
  const writer=get('write');
  let script=writer.scriptSource!;
  if(fault==='missing') script=script.replace('"In"+"side"','$absent');
  if(fault==='mixed') script=script.replace('$state=1 OR','$state=1 AND BUTTON #"hold" STATE=0 OR');
  if(fault==='tracking') script+='\n'+script.split('\n').at(-1);
  if(fault==='cycle') script=script.replace('$first+", left"','$kind+"x"');
  if(fault==='unclassified') layout.nativeDraft!.links.push({ref:9999,kind:1,from:get('backup').nativeOrigin!.ref,to:get('side').nativeOrigin!.ref,unresolved:false});
  writer.scriptSource=script;
  expect(resolveRecordingLayout(layout,[get('side').id]).unavailable.has(writer.id)).toBe(true);
});

it('limits a passive native output to one text and one colour without enabling a recording route', () => {
  const {layout,get}=draft('writer-branches');
  const lamp=get('lamp');
  const script=lamp.scriptSource!;
  for (const active of [false,true]) {
    const view=resolveRecordingLayout(layout, active?[get('side').id]:[]);
    expect(view.unavailable.has(lamp.id)).toBe(true);
    expect(view.statuses.get(lamp.id)).toMatchObject({effects:{presentation:{
      output:'Tracking',outputColor:active?'rgb(255, 0, 0)':'rgb(0, 0, 255)',
    }}});
  }
  for(const extra of ['SHOW "extra"', 'RENAME "wrong"', 'OUTPUT COLOR (0,0,0)', 'UNKNOWN']) {
    lamp.scriptSource=script+'\n'+extra;
    expect(resolveRecordingLayout(layout,[]).statuses.get(lamp.id)?.status).not.toBe('resolved');
  }
  lamp.scriptSource=script;
  layout.nativeDraft!.omittedScriptFields.push('unknown');
  expect(resolveRecordingLayout(layout,[]).statuses.get(lamp.id)?.status).not.toBe('resolved');
});

it('uses explicit groups for matching, display, guarded writes and early exits after a raw import and reopen',()=>{
  const {layout,get}=draft();
  const [writer,manual]=[get('write'),get('manual')];
  const test='(BUTTON #"hold" STATE=1 OR BUTTON #"run" STATE=1) AND NOT (BUTTON #"side" STATE=1)';
  const self='BUTTON #"write" STATE=1';
  manual.scriptSource=[
    'IF ('+test+', RENAME "Near", RENAME "Far")',
    'IF ('+test+', RENAME GROUP "On", RENAME GROUP "Off")',
    'IF ('+test+', SHOW "Selected", SHOW "Other")',
    'IF ('+test+', OUTPUT COLOR (0,100,0), OUTPUT COLOR (100,0,0))',
  ].join('\n');
  for (const program of [
    '$v="Near"\nIF ('+self+' AND ('+test+'), ADD LABEL "A":$v WITH ID "track")',
    '$v="Near"\nIF ('+test+', EXIT)\nIF ('+self+', ADD LABEL "A":$v WITH ID "track")',
    'IF ('+test+', $v="Near", $v="Far")\nIF ('+self+', ADD LABEL "A":$v WITH ID "track")',
  ]){
    writer.scriptSource=program;
    for(let bits=0;bits<8;bits++){
      const held=['write',...['hold','run','side'].filter((_,i)=>bits&(1<<i))].map(key=>get(key).id);
      const view=resolveRecordingLayout(JSON.parse(JSON.stringify(layout)),held);
      const active=!!(bits&3)&&!(bits&4);
      expect(view.statuses.get(manual.id)).toMatchObject({status:'resolved',effects:{
        rename:active?'Near':'Far',renameGroup:active?'On':'Off',
        presentation:{output:active?'Selected':'Other',outputColor:active?'rgb(0, 255, 0)':'rgb(255, 0, 0)'},
      }});
      const status=view.statuses.get(writer.id);
      if(status?.status!=='resolved'||!status.effects.activationRules)throw Error('missing writer: '+JSON.stringify(status));
      const fired=status.effects.activationRules.filter(rule=>rule.requires?.every(r=>held.includes(r.buttonId)===r.recording));
      const expected=program.startsWith('IF')?[active?'Near':'Far']:(program.includes('EXIT')?!active:active)?['Near']:[];
      expect(fired.map(r=>r.label.name)).toEqual(expected);
    }
  }
  for (const bad of [test.replace('(', '').replace(')', ''), test.replace('run','unknown'),test.replace('run','hold'),
    'NOT ('+test+')',test+' OR '+self,'('.repeat(9)+test+')'.repeat(9)]){
    writer.scriptSource='$v="No"\nIF ('+self+' AND ('+bad+'), ADD LABEL "A":$v WITH ID "track")';
    expect(resolveRecordingLayout(layout).unavailable.has(writer.id),bad).toBe(true);
  }
});
