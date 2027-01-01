import { editWorkingLink, type WorkingEffect } from '../../../../../../types/settings/workingLinks';
import {projectLinkedLabels, writerSignals} from '../linkedLabelWindow';
import {makeNativeDraft} from '../../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { resolveRecordingLayout } from '../nativeRecordingEdges';
import { strict as assert } from 'node:assert';
import { ledger, inspectedSession } from './session';
import { beforeAll, afterAll, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { readFamily } from '../../../../../../../electron/src/sportscodeWindow/recordingProfile';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from '../../gateways/codeWindowRuntimeFileGateway';
import { bindDirect, planDirect, presentDirect, withChanges } from './direct';
import { readFileSync } from 'node:fs';
const dir = mkdtempSync(join(tmpdir(), 'links-test-'));
beforeAll(() => {
  execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
    '-B',
    'scripts/tests/synthetic-links.py',
    dir,
  ]);
});
afterAll(() => rmSync(dir, { force: true, recursive: true }));
const load = (name: string) =>
  inspectedSession(readFamily(readFileSync(join(dir, name)), 'Draft'));
it('orders bridge operations and rejects cyclic and contradictory effects', () => {
  const controls = new Map([
    ['On Bridge', 'bridge'],
    ['Off Bridge', 'bridge'],
    ['Start', 'code'],
    ['Stop', 'code'],
    ['a', 'code'],
    ['b', 'code'],
    ['c', 'code'],
  ] as const);
  const graph: Parameters<typeof ledger>[0] = [
    { from: 'Start', to: 'On Bridge', kind: 'on' },
    { from: 'Stop', to: 'Off Bridge', kind: 'on' },
  ];
  for (const to of ['a', 'b', 'c']) {
    graph.push(
      { from: 'On Bridge', to, kind: 'on' },
      { from: 'Off Bridge', to, kind: 'off' },
    );
  }
  const lookup: Parameters<typeof ledger>[1] = () => (id) => {
    for (const [name, kind] of controls) if (id === name) return { name, kind };
  };
  for (const edges of [graph, [...graph].reverse()]) {
    const l = ledger(edges, lookup, new Map());
    const open = () =>
      l
        .snapshot()
        .filter((x) => x.end === undefined)
        .map((x) => x.id)
        .sort();
    assert.ok(l.press('Stop', 1).ok);
    assert.deepEqual(open(), ['Stop']);
    assert.ok(l.press('Stop', 2).ok);
    assert.deepEqual(open(), []);
    assert.ok(l.press('Start', 3).ok);
    assert.deepEqual(open(), ['Start', 'a', 'b', 'c']);
    assert.ok(l.press('Stop', 6).ok);
    assert.deepEqual(open(), ['Start', 'Stop']);
    assert.equal(
      l.snapshot().filter((x) => x.start === 3 && x.end === 6).length,
      3,
    );
  }
  for (const [to, kind] of [
    ['Start', 'on'],
    ['a', 'off'],
  ] as const) {
    const l = ledger(
      [...graph, { from: 'On Bridge', to, kind }],
      lookup,
      new Map(),
    );
    assert.equal(l.press('Start', 1).ok, false);
    assert.deepEqual(l.snapshot(), []);
  }
});
it('rejects unknown shapes and preserves title-independent timing and label order', () => {
  for (const name of [
    'version',
    'unknown',
    'wrapper',
    'class',
    'duplicate',
    'regex',
    'extra',
    'self',
    'reversed',
    'json',
    'compressed',
  ]) {
    assert.throws(() => load(name), name);
  }
  let earlier: string[] | undefined;
  for (const name of ['normal', 'renamed', 'negated', 'output']) {
    const session = load(name);
    const [a, b, third] = session.controls;
    if (earlier)
      assert.deepEqual(
        earlier,
        session.controls.map((c) => c.id),
      );
    earlier = session.controls.map((c) => c.id);
    assert.equal(session.edges.length, 5);
    for (const key of [true, false]) {
      const trial = session.create();
      const press = (c: typeof a, t: number) =>
        key ? trial.key(c.chord!, t) : trial.press(c.id, t);
      assert.ok(press(a, 8).ok);
      assert.ok(press(third, 12).ok);
      const [old, next, event] = [a, b, third].map(
        (c) => trial.snapshot().find((x) => x.id === c.id)!,
      );
      assert.equal(old.end, 12);
      assert.deepEqual(old.labels, [{ group: 'Group', value: 'Before' }]);
      assert.equal(next.start, 12);
      assert.deepEqual(next.labels, [{ group: 'Group', value: 'After' }]);
      assert.equal(event.start, 7);
      assert.equal(next.name, name === 'renamed' ? 'Changed' : 'B');
      assert.ok(press(a, 15).ok);
      assert.equal(trial.snapshot().find((x) => x.id === b.id)?.end, 15);
      assert.ok(press(b, 17).ok);
      assert.equal(
        trial.snapshot().filter((x) => x.id === a.id && x.end === 15).length,
        0,
      );
      assert.equal(
        trial.snapshot().filter((x) => x.id === a.id && x.end === 17).length,
        1,
      );
    }
  }
  for (const name of ['cycle', 'unsupported']) {
    const session = load(name),
      trial = session.create();
    assert.equal(trial.press(session.controls[2].id, 5).ok, false);
    assert.deepEqual(trial.snapshot(), []);
  }
});
it('checks fixed length and directed stop without reverse or duplicate dispatch', () => {
  for (const extend of [true, false]) {
    const l = ledger(
      [],
      () => () => ({ kind: 'code', name: 'Sample', lead: 2, lag: 3, extend }),
      new Map(),
    );
    l.press('test', 1);
    l.press('test', 2);
    l.advance(8);
    assert.deepEqual(
      l.snapshot().map((r) => [r.start, r.end]),
      [[0, extend ? 5 : 4]],
    );
    assert.equal(l.advance(4).ok, false);
  }

  // Remove the exclusive edge so it cannot mask a reversed stop link.
  {
    const session = load('direction');
    const [a, b, x] = session.controls;
    const l = session.create();
    assert.ok(l.press(a.id, 10).ok);
    assert.ok(l.key(x.chord!, 13).ok);
    assert.deepEqual(
      l
        .snapshot()
        .filter((r) => r.end === undefined)
        .map((r) => r.id),
      [x.id, b.id],
    );
    assert.ok(l.key(a.chord!, 15).ok);
    assert.deepEqual(
      l
        .snapshot()
        .filter((r) => r.end === undefined)
        .map((r) => r.id),
      [x.id, b.id, a.id],
    );
  }
  {
    const session = load('relay'),
      l = session.create();
    assert.equal(l.press(session.controls[2].id, 5).ok, false);
    assert.deepEqual(l.snapshot(), []);
  }
  {
    const session = load('collision'),
      l = session.create();
    assert.equal(l.key(session.controls[0].chord!, 5).ok, false);
    assert.deepEqual(l.snapshot(), []);
  }
});
it('resolves only complete rules and expires relays on the recording clock', () => {
  for (const name of ['rules', 'retitled', 'badRules', 'conflict']) {
    const s = load(name);
    const [a, b, code] = s.controls,
      l = s.create();
    assert.ok(!l.key(code.chord!, 0).ok);
    assert.deepEqual(l.snapshot(), []);
    assert.ok(l.key(a.chord!, 1).ok);
    if (name === 'conflict') assert.ok(l.press(b.id, 1.5).ok);
    const prior = l.snapshot();
    const result = l.key(code.chord!, 2);
    if (name === 'badRules' || name === 'conflict') {
      assert.equal(result.ok, false);
      assert.deepEqual(l.snapshot(), prior);
      continue;
    }
    assert.ok(result.ok);
    assert.equal(s.get([])(code.id)?.layer, 'back');
    assert.equal(s.get([a.id])(code.id)?.layer, 'front');
    assert.equal(
      result.rows[1].name,
      name === 'rules' ? 'Phase Old!' : 'Phase New!',
    );
    assert.deepEqual(result.rows[1].labels, [
      { group: 'Group', value: 'First' },
    ]);
    assert.ok(l.press(code.id, 3).ok);
    assert.ok(l.press(b.id, 4).ok);
    assert.ok(l.press(code.id, 5).ok);
    assert.equal(l.snapshot().at(-1)!.labels[0].value, 'Second');
  }
  for (const name of ['delay', 'badDelay', 'compoundDelay']) {
    const s = load(name);
    const [start, , target, label, bridge] = s.controls;
    for (const at of [4.999, 5, 6]) {
      const l = s.create();
      assert.ok(l.key(start.chord!, 0).ok);
      const result = l.press(label.id, at);
      if (at >= 5 || name === 'badDelay') {
        assert.equal(result.ok, false);
        assert.equal(l.pending().size, 0);
        assert.equal(l.snapshot().length, 1);
        continue;
      }
      assert.ok(result.ok);
      assert.equal(result.rows[1].id, target.id);
      if (name === 'compoundDelay') assert.equal(result.rows[1].name, 'Timed');
      assert.equal(l.pending().get(bridge.id), at + 3);
      assert.equal(l.press(label.id, at).ok, false);
      assert.ok(l.advance(at + 3).ok);
      assert.equal(l.pending().size, 0);
      assert.equal(l.snapshot()[0].end, 5);
      assert.equal(l.snapshot()[1].end, undefined);
    }
  }
});
it('checks target restrictions and preserves labels after a reset', () => {
  for (const reason of [
    'Incomplete',
    'Version',
    'Swap',
    'NoPair',
    'Extra',
    'Mismatch',
    'Role',
    'Script',
    'Reverse',
    'Contradiction',
  ]) {
    assert.throws(() => load('group' + reason), reason);
  }
  for (const variant of ['group', 'groupPair']) {
    const session = load(variant);
    const [a, b, reset, label, , peer] = session.controls;
    for (const [first, second] of [
      [a, peer],
      [peer, a],
    ]) {
      const run = session.create();
      assert.ok(run.press(first.id, 1).ok);
      assert.ok(run.press(second.id, 2).ok);
      assert.ok(run.press(label.id, 3).ok);
      const start = run.snapshot();
      assert.deepEqual(
        start.map((r) => [r.id, r.end]),
        [
          [first.id, 2],
          [second.id, undefined],
          [b.id, undefined],
        ],
      );
      assert.deepEqual(
        start.map((r) => r.labels),
        [
          [],
          variant === 'group' ? [{ group: 'Scope', value: 'Before' }] : [],
          [],
        ],
      );
      assert.ok(run.key(reset.chord!, 10).ok);
      assert.deepEqual(
        run.snapshot().slice(0, 3),
        start.map((r) => ({ ...r, end: r.end ?? 10 })),
      );
      assert.ok(run.press(first.id, 11).ok);
      assert.equal(run.snapshot()[3].end, undefined);
      assert.ok(run.advance(14).ok);
      assert.equal(run.snapshot()[3].end, 14);
      assert.equal(run.snapshot()[4].end, undefined);
    }
  }
  console.log(
    'compressed scoped labels, paired labels, reset direction, persistence and counterexamples passed',
  );
  {
    const s = load('groupBlocked');
    const l = s.create();
    assert.ok(l.press(s.controls[0].id, 1).ok);
    const before = l.snapshot();
    assert.equal(l.press(s.controls[3].id, 2).ok, false);
    assert.deepEqual(l.snapshot(), before);
  }
});
it('does not take ownership of unrelated scripts or detached and changed working files', () => {
  const { layout } = load('direction');
  assert.equal(bindDirect(undefined, layout), undefined);
  for (const scriptSource of ['PUSH BUTTON DOWN #"main"', 'ADD LABEL "Try"']) {
    const changed = structuredClone(layout);
    const spare = changed.buttons[4];
    spare.scriptSource = scriptSource;
    assert.equal(bindDirect(layout, changed), undefined);
    assert.ok(!bindDirect(changed, changed)!.controlled.has(spare.id));
  }
  const renamed = structuredClone(layout);
  renamed.buttons[0].name = 'Renamed';
  const direct = bindDirect(layout, renamed)!;
  const plan = planDirect(
    direct.session,
    {
      scope: 'one',
      time: 1,
      id: renamed.buttons[0].id,
      sessions: {},
      labels: {},
    },
    new Map(),
  );
  assert.equal(plan?.opening.Renamed.source?.buttonId, layout.buttons[0].id);
  assert.equal(
    planDirect(
      direct.session,
      {
        scope: 'other',
        time: 2,
        id: layout.buttons[2].id,
        sessions: plan!.opening,
        labels: {},
      },
      new Map(),
    ),
    undefined,
  );
});

it('accepts working key edits only over the exact validated graph and source shortcut', () => {
  for (const sample of ['normal', 'negated']) {
    const {layout}=load(sample);
    const edited=structuredClone(layout);
    const first=edited.buttons[0];
    first.workingShortcut={key:'Shift+U',show:true};
    assert.ok(bindDirect(layout,edited)?.controlled.has(first.id));
    first.workingShortcut={key:null,show:false};
    assert.ok(bindDirect(layout,edited)?.controlled.has(first.id));
    assert.equal(bindDirect(undefined,edited),undefined);
    const noEdges=structuredClone(edited);
    noEdges.nativeDraft!.links=[];
    assert.equal(bindDirect(layout,noEdges),undefined);
    delete first.nativeOrigin!.shortcut;
    assert.equal(bindDirect(layout,edited),undefined);
  }
});

it('reads passive calculations from an archive and a saved copy without granting an input role', async () => {
  const {makeNativeDraft}=await import('../../../../../../../electron/src/sportscodeWindow/nativeDraft');
  const {percentagePreviews}=await import('../reportMetrics');
  const {createCodeWindowFilePayload,isCodeWindowFilePayload}=await import('../../gateways/codeWindowRuntimeFileGateway');
  const bytes=readFileSync(join(dir,'displays'));
  const {layout}=makeNativeDraft(bytes,'Generated');
  const invalid=makeNativeDraft(readFileSync(join(dir,'badFrame')),'Invalid').layout;
  assert.equal(invalid.nativeDraft?.rememberedWindowFrameRaw,undefined);
  assert.equal(resolveRecordingLayout(invalid).percentage?.cells.size,0);
  const {reconcileNativeDraft}=await import('../../../../../../../electron/src/sportscodeWindow/reconcileNativeDraft');
  const saved=JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
  if(!isCodeWindowFilePayload(saved))throw Error('saved shape');
  const older=structuredClone(saved);
  delete older.layout.nativeDraft!.rememberedWindowFrameRaw;
  assert.equal(resolveRecordingLayout(older.layout).percentage?.cells.size,0);
  const packet=reconcileNativeDraft(layout,older);
  if(!isCodeWindowFilePayload(packet))throw Error('saved document');
  const entries=['First','Second'].map((actionName,index)=>({
    id:String(index),actionName,startTime:0,endTime:index?4:6,labels:[],memo:'',
  }));
  for(const doc of [layout,saved.layout,packet.layout]){
    const lookup=(id:string)=>doc.buttons.find(b=>b.scriptIdentifier===id)!;
    assert.deepEqual(doc.nativeDraft?.rememberedWindowFrameRaw,{x:-8,y:4,width:320,height:120});
    assert.ok(doc.nativeDraft?.omittedWindowFields.includes('m_rememberedWindowFrame'));
    const watch=lookup('watch').id;
    const source=lookup('source').id;
    const original=JSON.stringify(doc);
    const base=resolveRecordingLayout(doc);
    const current=resolveRecordingLayout(doc,[source]);
    assert.match(base.nativeIssues.get(watch)??'', /0\/1/);
    assert.match(current.nativeIssues.get(watch)??'', /1\/1/);
    assert.equal(current.passive,undefined);
    const unnamedId = structuredClone(doc);
    delete unnamedId.buttons.find(b => b.id === watch)!.scriptIdentifier;
    const hint = resolveRecordingLayout(unnamedId, [source]);
    assert.match(hint.nativeIssues.get(watch) ?? '', /1\/1/);
    assert.ok(hint.unavailable.has(watch));
    assert.equal(hint.passive, undefined);
    const graph=lookup('graph').id;
    assert.ok(current.unavailable.has(graph));
    assert.equal(current.metrics?.get(graph)?.chart?.[0].linked,true);
    assert.equal(current.metrics?.get(graph)?.chart?.[0].fill,'rgb(255, 0, 0)');
    const preview=percentagePreviews(current,entries);
    assert.deepEqual(preview.map(p=>p.durationOutput??p.outputColor),
      ['60%','40%','#ff0000','#0000ff']);
    for(const id of [watch,...preview.map(x=>x.buttonId)])assert.ok(current.unavailable.has(id));
    assert.equal(JSON.stringify(doc),original);
  }
  for(const fault of ['duplicate','extra','linked','key','opaque','clear','partialFill','otherRole','mixed','expression','partial']){
    const copy=structuredClone(layout);
    const b=copy.buttons.find(x=>x.scriptIdentifier==='lit')!;
    if(fault==='duplicate')copy.buttons.push({...b,id:'other'});
    if(fault==='extra')b.scriptSource='PUSH BUTTON DOWN #"source"';
    if(fault==='key')b.hotkey='k';
    if(fault==='linked')copy.nativeDraft!.links.push({from:b.nativeOrigin!.ref,to:0,ref:12345,kind:0,unresolved:true});
    if(fault==='otherRole')b.nativeOrigin!.kind=777;
    if(fault==='clear'||fault==='partialFill')
      b.nativeOrigin!.appearance!.fill!.a=fault==='clear'?0:0.5;
    if(fault==='opaque')b.nativeOrigin!.actionTypeRaw='unreadable';
    if(fault==='mixed')b.type='inactive';
    if(fault==='expression')b.nativeOrigin!.scriptRegularExpression=true;
    if(fault==='partial')delete b.nativeOrigin!.scriptRegularExpression;
    assert.equal(resolveRecordingLayout(copy).percentage?.cells.size,0,fault);
  }
  assert.deepEqual(readFileSync(join(dir,'displays')),bytes);
});

it('keeps archived output separate from title, recording label and working edits', async () => {
  const { makeNativeDraft } = await import('../../../../../../../electron/src/sportscodeWindow/nativeDraft');
  const { reconcileNativeDraft } = await import('../../../../../../../electron/src/sportscodeWindow/reconcileNativeDraft');
  const { createCodeWindowFilePayload, isCodeWindowFilePayload } =
    await import('../../gateways/codeWindowRuntimeFileGateway');
  const bytes = readFileSync(join(dir, 'output'));
  const { layout } = makeNativeDraft(bytes, 'Output');
  const saved = JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
  if (!isCodeWindowFilePayload(saved)) throw Error('Invalid round trip');
  const old = structuredClone(saved);
  old.layout.nativeDraft!.omittedButtonFields.push(
    'm_showOutput', 'm_defaultOutput', 'm_outputStringAttributes.cw',
  );
  old.layout.buttons[3].name = 'Edited';
  for (const b of old.layout.buttons) {
    const style = b.nativeOrigin?.appearance;
    if (style) {
      delete style.defaultOutput;
      delete style.showOutput;
      delete style.outputText;
    }
  }
  const reopened = reconcileNativeDraft(layout, old);
  if (!isCodeWindowFilePayload(reopened)) throw Error('Invalid working copy');
  assert.equal(reopened.layout.buttons[3].name, 'Edited');
  for (const doc of [layout, saved.layout, reopened.layout]) {
    const appearance = doc.buttons.map(b => b.nativeOrigin?.appearance);
    assert.equal(appearance[0]?.showOutput, false);
    assert.equal(appearance[0]?.defaultOutput, '');
    assert.equal(appearance[1]?.showOutput, undefined);
    assert.equal(appearance[3]?.showOutput, true);
    assert.equal(appearance[3]?.showTitle, false);
    assert.equal(appearance[3]?.defaultOutput, 'Zone 名');
    assert.equal(appearance[3]?.outputText?.underline, true);
  }
  assert.deepEqual(readFileSync(join(dir, 'output')), bytes);
  const bad = makeNativeDraft(readFileSync(join(dir, 'badOutput')), 'Invalid').layout;
  for (const field of ['m_showOutput', 'm_defaultOutput'])
    assert.ok(bad.nativeDraft?.omittedButtonFields.includes(field));
  assert.equal(bad.buttons[0].nativeOrigin?.appearance?.showOutput, undefined);
  assert.equal(bad.buttons[1].nativeOrigin?.appearance?.defaultOutput, undefined);
});

it('keeps observed chart attributes distinct from read-only movie and filter gestures across reopen', async () => {
  const { makeNativeDraft } = await import('../../../../../../../electron/src/sportscodeWindow/nativeDraft');
  const { reconcileNativeDraft } = await import('../../../../../../../electron/src/sportscodeWindow/reconcileNativeDraft');
  const { createCodeWindowFilePayload, isCodeWindowFilePayload } = await import('../../gateways/codeWindowRuntimeFileGateway');
  const { collectInstanceCounts, liveButtonCounts, matchesCount } = await import('../instanceCounts');
  const { observedChartDetails, validChartRecord } = await import('../../../../../../types/settings/observedChart');
  const bytes = readFileSync(join(dir,'preview'));
  const raw = makeNativeDraft(bytes,'Untouched').layout;
  const packet: unknown = JSON.parse(JSON.stringify(createCodeWindowFilePayload(raw)));
  if (!isCodeWindowFilePayload(packet)) throw Error('save');
  const old = structuredClone(packet);
  old.layout.buttons.reverse();
  for (const b of old.layout.buttons) {
    delete b.nativeOrigin!.chartRaw;
    delete b.nativeOrigin!.autoloadRenamesRaw;
  }
  assert.equal(resolveRecordingLayout(old.layout).clipPreviews?.size, 0);
  const restored = reconcileNativeDraft(raw, old);
  if (!isCodeWindowFilePayload(restored)) throw Error('restore');
  const scenes = ['B','A','A'].map((actionName,i)=>({
    actionName, labels:[{group:'Outcome',name:i === 2 ? 'Lost' : 'Won'}],
  }));
  const ctx = { team1Name:'', team2Name:'' };
  for (const layout of [raw, packet.layout, restored.layout]) {
    const get = (id:string) => layout.buttons.find(b=>b.scriptIdentifier===id)!;
    const grid = get('bounds');
    const pair = get('paired');
    assert.equal(pair.nativeOrigin!.autoloadRenamesRaw, false);
    const record = grid.nativeOrigin!.chartRaw;
    assert.ok(validChartRecord(record));
    assert.equal(record.heatMapOrigin,7);
    assert.equal(record.heatMapFieldIsPortrait,false);
    assert.match(observedChartDetails(record)!, /横向き.*行 6.*列 7.*X 下限 0.*Y 上限 45/);
    assert.equal(validChartRecord({...record,type:true}),false);
    assert.equal(validChartRecord({...record,heatMapYMin:NaN}),false);
    assert.equal(layout.buttons.find(b=>b.name==='Event')?.nativeOrigin?.chartRaw,'unreadable');
    assert.equal(layout.buttons.find(b=>b.name==='B')?.nativeOrigin?.role,'code');
    const p = resolveRecordingLayout(layout);
    assert.ok(p.unavailable.has(grid.id));
    assert.ok(p.unavailable.has(pair.id));
    assert.deepEqual([...(p.clipPreviews ?? [])],[pair.id]);
    const query = p.filters?.get(get('result').id);
    assert.equal(query?.row,'A');
    assert.deepEqual(query.choices.map(v=>v.label),['Won','Lost']);
    const clips = collectInstanceCounts(p, scenes, ctx, 'canvas').filter(c=>c.archivePreview);
    assert.equal(clips.length,1);
    assert.equal(clips[0].count,1);
    assert.deepEqual(scenes.filter(s=>matchesCount(s,clips[0])),[scenes[1]]);
    assert.deepEqual(liveButtonCounts(clips),[]);
    assert.equal(p.passive,undefined);
    assert.equal(p.recordingRoutes?.has(pair.id) ?? false,false);
  }
  for (const fault of ['toggle','script','key','links','version','unknown','regex','renames','invalidRename','wrapper']) {
    const layout = structuredClone(raw);
    const pair = layout.buttons.find(b=>b.scriptIdentifier==='paired')!;
    if(fault==='wrapper')layout.nativeDraft!.archiveProfile!.shapes.find(s=>s.role==='wrapper')!.classes[0]='Other';
    if(fault==='renames')pair.nativeOrigin!.autoloadRenamesRaw=true;
    if(fault==='invalidRename')pair.nativeOrigin!.autoloadRenamesRaw='unreadable';
    if(fault==='toggle')pair.nativeOrigin!.actionTypeRaw=1;
    if(fault==='script')pair.scriptSource+='\nPUSH BUTTON UP';
    if(fault==='key')pair.hotkey='x';
    if(fault==='version')layout.nativeDraft!.archiveProfile!.documentVersion='9.1.1';
    if(fault==='unknown')layout.nativeDraft!.omittedButtonFields.push('unknown');
    if(fault==='regex')pair.nativeOrigin!.scriptRegularExpression=true;
    if(fault==='links')layout.nativeDraft!.links.push({ref:900,kind:1,from:pair.nativeOrigin!.ref,to:layout.buttons[1].nativeOrigin!.ref,unresolved:false});
    const projected=resolveRecordingLayout(layout);
    assert.equal(projected.clipPreviews?.size,0,fault);
    assert.ok(projected.unavailable.has(pair.id),fault);
  }
  assert.deepEqual(readFileSync(join(dir,'preview')),bytes);
});

it('binds literal passive labels only with a fresh unlinked profile and no conflicting writes',()=>{
 const layout=readFamily(readFileSync(join(dir,'displays')), 'Draft');
 const watch=layout.buttons.find(b=>b.scriptIdentifier==='watch')!;
 const source=layout.buttons.find(b=>b.scriptIdentifier==='source')!;
 const read=()=>resolveRecordingLayout(layout,[source.id],undefined,[],[],true);
 assert.equal(resolveRecordingLayout(layout).passive,undefined);
 const active=read();
 assert.ok(active.unavailable.has(watch.id));
 assert.ok(active.passive?.codes.has(source.id));
 assert.equal(active.passive?.programs.get(watch.id)?.[0].label.name,'Yes');
 const script=watch.scriptSource!;
 watch.scriptSource=script+'\nEXIT';
 assert.equal(read().passive,undefined);
 watch.scriptSource=script;
 layout.buttons.find(b=>b.scriptIdentifier==='lit')!.scriptSource=script;
 assert.equal(read().passive,undefined);
});

it('binds compound state reads and static ID titles before applying both sides of a native transition', () => {
  const source = load('compound').layout;
  const saved: unknown = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(source)),
  );
  if (!isCodeWindowFilePayload(saved)) throw Error('save');
  for (const layout of [source, saved.layout]) {
    const direct = bindDirect(source, layout);
    assert.ok(direct);
    const { session } = direct;
    const [a, b, event] = session.controls;
    for (const byKey of [false, true]) {
      const state = session.create();
      const press = (c: typeof a, t: number) =>
        byKey ? state.key(c.chord!, t) : state.press(c.id, t);
      assert.ok(press(a, 8).ok);
      assert.ok(press(event, 12).ok);
      const row = (id: string) => state.snapshot().find((x) => x.id === id)!;
      assert.equal(row(a.id).end, 12);
      assert.deepEqual(row(a.id).labels, [{ group: 'Origin', value: 'A' }]);
      assert.deepEqual(row(b.id).labels, [
        { group: 'Destination', value: 'B' },
      ]);
      assert.equal(row(event.id).start, 7);
      assert.deepEqual(row(event.id).labels, []);
    }
  }
  for (const file of ['missingState', 'ambiguous', 'collide', 'noTitle', 'selfCycle']) {
    const session = load(file);
    const trial = session.create();
    assert.ok(trial.press(session.controls[0].id, 8).ok);
    const before = JSON.stringify(trial.snapshot());
    assert.equal(trial.press(session.controls[2].id, 12).ok, false, file);
    assert.equal(JSON.stringify(trial.snapshot()), before);
  }
});

it('exposes only known, stable Code state to a separate native label window through the writer snapshot', () => {
  const source=load('compound').layout;
  const reader=makeNativeDraft(Buffer.from(readFileSync('electron/src/sportscodeWindow/Joint.synthetic.b64','utf8'),'base64'),'Reader').layout;
  const target=reader.buttons.find(b=>b.scriptIdentifier==='contextLabel')!;
  target.scriptSource='IF (BUTTON "A" STATE IN WINDOW "' + source.name + '"=1,RENAME "Origin",RENAME "Next")';
  const wire:unknown=JSON.parse(JSON.stringify(createCodeWindowFilePayload(source)));
  if(!isCodeWindowFilePayload(wire)) throw Error('save');
  for(const writer of [source,wire.layout]){
    const verified=bindDirect(source,writer);
    assert.ok(verified);
    const [a,b,event]=verified.session.controls;
    const trial=verified.session.create();
    const held=()=>trial.snapshot().filter(row=>row.end===undefined).map(row=>row.id);
    const view=(direct?:typeof verified)=>projectLinkedLabels(writer,reader,held(),[],[],undefined,direct);
    const read=()=>view(verified)?.layout?.buttons.find(button=>button.id===target.id)?.labelValue;
    assert.ok(trial.key(a.chord!,8).ok);
    assert.ok(view()?.unavailable.has(target.id));
    assert.equal(read(),'Origin');
    assert.ok(trial.press(event.id,12).ok);
    assert.equal(read(),'Next');
    assert.ok(held().includes(b.id));
    const snapshot=writerSignals(writer,held(),[],[],verified);
    assert.equal(snapshot?.read('state','B'),'1');
    assert.equal(snapshot?.read('state','Before'),undefined);
    assert.equal(view(verified)?.unavailable.has(target.id),false);
    assert.equal(projectLinkedLabels(writer,{...reader,name:writer.name},held(),[],[],undefined,verified),undefined);
    assert.equal(writerSignals({...writer},held(),[],[],verified)?.read('state','B'),undefined);
  }
});

it('keeps ID-based label values current on a renamed working copy but does not rebind a missing name', () => {
  const source=load('compound').layout;
  const [a,b]=source.buttons;
  const rename=(id:string)=>({...source,buttons:source.buttons.map(btn=>btn.id===id?{...btn,name:'New'}:btn)});
  const current=bindDirect(source,rename(a.id))!.session.create();
  assert.ok(current.press(a.id,1).ok);
  assert.ok(current.press(source.buttons[2].id,7).ok);
  assert.deepEqual(current.snapshot()[0].labels,[{group:'Origin',value:'New'}]);
  const missing=bindDirect(source,rename(b.id))!.session.create();
  assert.ok(missing.press(a.id,1).ok);
  assert.equal(missing.press(source.buttons[2].id,7).ok,false);
  assert.equal(missing.snapshot()[0].end,undefined);
});

it('projects only verified scalar output across linked windows and records the native labels, never their SHOW text',()=>{
  const source=load('statusOutput').layout;
  const saved:unknown=JSON.parse(JSON.stringify(createCodeWindowFilePayload(source)));
  if(!isCodeWindowFilePayload(saved)) throw Error('save');
  const reader=makeNativeDraft(Buffer.from(readFileSync('electron/src/sportscodeWindow/Joint.synthetic.b64','utf8'),'base64'),'Reader').layout;
  const target=reader.buttons.find(b=>b.scriptIdentifier==='contextLabel')!;
  target.scriptSource='RENAME BUTTON "code2" IN WINDOW "' + source.name + '"';
  for(const layout of [source,saved.layout]){
    const direct=bindDirect(source,layout)!;
    const [a,b,event,label]=direct.session.controls;
    for(const key of [false,true]){
      const state=direct.session.create();
      const held=()=>state.snapshot().filter(row=>row.end===undefined).map(row=>row.id);
      const display=(id:string)=>{
        const view=presentDirect(resolveRecordingLayout(layout,held()),direct,held(),{});
        const result=view.statuses.get(id);
        assert.ok(result?.status==='resolved' && !view.unavailable.has(id));
        return result.effects.presentation;
      };
      const read=()=>projectLinkedLabels(layout,reader,held(),[],[],undefined,direct)?.layout?.buttons.find(x=>x.id===target.id)?.labelValue;
      assert.equal(display(event.id)?.output,'Ready code2');
      assert.equal(display(event.id)?.outputColor,'rgb(0, 0, 255)');
      assert.equal(display(label.id)?.output,'0');
      assert.equal(read(),'Ready code2');
      assert.ok(state.press(a.id,8).ok);
      assert.equal(display(label.id)?.output,'1');
      assert.equal(display(event.id)?.output,'Last A!');
      assert.equal(display(event.id)?.outputColor,'rgb(0, 255, 0)');
      assert.equal(display(event.id)?.titleColor,'rgb(255, 0, 0)');
      assert.equal(read(),'Last A!');
      assert.ok((key?state.key(event.chord!,12):state.press(event.id,12)).ok);
      const row=(id:string)=>state.snapshot().find(r=>r.id===id)!;
      assert.equal(row(a.id).end,12);
      assert.deepEqual(row(a.id).labels,[{group:'Source',value:'Previous'}]);
      assert.deepEqual(row(b.id).labels,[{group:'Group',value:'After'}]);
      assert.equal(row(event.id).name,'Event');
      assert.equal(read(),'Ready code2');
      const live=writerSignals(layout,held(),[],[],direct);
      assert.equal(live?.read('state','Event'),'1');
      assert.equal(live?.read('named-output','Event'),'Ready code2');
      assert.equal(live?.read('state','Ready code2'),undefined);
    }
  }
  const dynamic=structuredClone(source);
  dynamic.buttons[0].nativeOrigin!.autoloadRenamesRaw=true;
  const automatic=bindDirect(dynamic,dynamic)!;
  assert.equal(automatic.session.get([])(dynamic.buttons[2].id),undefined);
  assert.equal(writerSignals(dynamic,[],[],[],automatic)?.read('state','A'),undefined);
  const numeric=load('directBit').layout;
  const verified=bindDirect(numeric,numeric)!;
  const [a,,event]=verified.session.controls;
  assert.equal(verified.session.get([a.id])(event.id)?.display?.output,'1');
  assert.equal(writerSignals(numeric,[a.id],[],[],verified)?.read('output','code2'),undefined);
  for(const name of ['dualOr','dualAnd']){
    const session=load(name);
    const [left,right,button]=session.controls;
    const show=(ids:string[])=>session.get(ids)(button.id)?.display?.output;
    assert.equal(show([]),name==='dualOr'?'Yes':'No');
    assert.equal(show([left.id]),'Yes');
    assert.equal(show([right.id]),'No');
  }
  for (const name of ['brokenChoice','overwriteChoice']) {
    const invalid = load(name);
    const attempt=invalid.create();
    assert.ok(attempt.key(invalid.controls[0].chord!,5).ok);
    assert.equal(attempt.press(invalid.controls[2].id,10).ok,false);
    assert.equal(attempt.snapshot().length,1);
    assert.equal(attempt.snapshot()[0].end,undefined);
  }
  const partition = load('partition');
  const [left, right, item] = partition.controls;
  assert.equal(partition.get([])(item.id)?.display?.output,'Idle');
  for (const ids of [[left.id],[right.id],[left.id,right.id]])
    assert.equal(partition.get(ids)(item.id)?.display?.output,'Active');
  const pair = load('pairedChoice');
  const [start,,finish,mark]=pair.controls;
  const timeline = pair.create();
  assert.equal(pair.get([])(mark.id)?.display?.output,'Idle');
  assert.ok(timeline.key(start.chord!,5).ok);
  assert.equal(pair.get([start.id])(mark.id)?.display?.output,'A end');
  assert.ok(timeline.key(finish.chord!,10).ok);
  assert.deepEqual(timeline.snapshot()[0].labels,[{group:'Phase',value:'A end'}]);
  for(const name of ['partialOverlap','dualConflict','outputClash','idleClash','invalidPaint','lostSource','cycleOutput','unknownDisplay']){
    const layout=load(name).layout;
    const direct=bindDirect(layout,layout)!;
    const trial=direct.session.create();
    if(name!=='cycleOutput')assert.ok(trial.press(layout.buttons[0].id,8).ok);
    const prior=JSON.stringify(trial.snapshot());
    assert.equal(trial.key(direct.session.controls[2].chord!,12).ok,false,name);
    assert.equal(JSON.stringify(trial.snapshot()),prior,name);
    assert.equal(writerSignals(layout,[],[],[],direct)?.read('output','code2'),undefined,name);
  }
});

it('keeps passive output, paired footage and reordered chart series on one archive row ID across a rename and reopen', async()=>{
  const {collectInstanceCounts,matchesCount}=await import('../instanceCounts');
  const {collectReportMetrics}=await import('../reportMetrics');
  const bytes=readFileSync(join(dir,'namedSets'));
  const source=makeNativeDraft(bytes,'Draft').layout;
  const ctx={team1Name:'',team2Name:''};
  const renamed=structuredClone(source);
  renamed.buttons.find(b=>b.scriptIdentifier==='source')!.name='New " AND " title';
  const query=(layout:typeof source,id:string)=>layout.buttons.find(b=>b.scriptIdentifier===id)!;
  const packet:unknown=JSON.parse(JSON.stringify(createCodeWindowFilePayload(renamed)));
  if(!isCodeWindowFilePayload(packet))throw Error('save');
  for(const layout of [source,packet.layout]){
    const row=query(layout,'source').name;
    const scene=(id:string,actionName:string,outcome:string,phase='Attack')=>({
      id,actionName,startTime:4,endTime:8,memo:'',
      labels:[{group:'Phase',name:phase},{group:'Result',name:outcome}],
    });
    const items=[scene('won',row,'Won'),scene('other','Other','Won'),scene('lost',row,'Lost'),
      scene('lost2',row,'Lost'),scene('def',row,'Won','Defense')];
    const report=resolveRecordingLayout(layout);
    const total=query(layout,'readCount').id, movie=query(layout,'review').id, chart=query(layout,'series').id;
    assert.ok(report.reportOnly?.get(total)?.displayOnly);
    assert.ok(!report.clipPreviews?.has(total));
    assert.ok(report.clipPreviews?.has(movie));
    assert.ok(!report.clipPreviews?.has(chart));
    const counts=collectInstanceCounts(report,items,ctx,'canvas');
    const play=counts.find(v=>v.buttonId===movie)!;
    const metric=collectReportMetrics(report,items).find(r=>r.buttonId===chart)!;
    assert.deepEqual(metric.points?.map(p=>[p.name,p.value]),[['Lost',2],['Won',1]]);
    assert.deepEqual(metric.linkedSeries,[true,true]);
    for(const filter of [play,metric.inputs[1]]){
      assert.deepEqual(items.filter(scene=>matchesCount(scene,filter)).map(s=>s.id),['won']);
    }
    assert.equal(counts.find(v=>v.buttonId===total)?.count,1);
    assert.equal(report.unavailable.has(chart),true);
  }
  const chart=query(source,'series');
  const script=chart.scriptSource!;
  for(const invalid of [script.replace('source','missing'),script.replace('$l)','$w)'),
    '$extra=BUTTON NAME "source"\n'+script,script.replace('$w=', '$ROW='),
    script+'\nPUSH BUTTON UP',script.replace('ROW=$row','ROW=$bad')]){
    chart.scriptSource=invalid;
    assert.equal(resolveRecordingLayout(source).metrics?.has(chart.id),false);
  }
  chart.scriptSource=script;
  const target=query(source,'source');
  const legacy=query(source,'paired');
  const set='(label "Won" or label "Lost") where row = $player';
  legacy.scriptSource='$player=BUTTON NAME "source"\nSHOW COUNT '+set+'\nSHOW '+set;
  assert.equal(resolveRecordingLayout(source).reportOnly?.get(legacy.id)?.kind,'row');
  for(const mode of [true,'unreadable',undefined] as const){
    target.nativeOrigin!.autoloadRenamesRaw=mode;
    const blocked=resolveRecordingLayout(source);
    assert.ok(!blocked.metrics?.has(chart.id));
    assert.ok(!blocked.reportOnly?.has(legacy.id));
    assert.ok(!blocked.reportOnly?.has(query(source,'readCount').id));
    assert.ok(!blocked.reportOnly?.has(query(source,'review').id));
    assert.ok(!blocked.clipPreviews?.has(query(source,'review').id));
  }
  target.nativeOrigin!.autoloadRenamesRaw=false;
  target.scriptSource='RENAME "Other"';
  const unavailable=resolveRecordingLayout(source);
  assert.ok(!unavailable.metrics?.has(chart.id));
  assert.ok(!unavailable.reportOnly?.has(query(source,'readCount').id));
  assert.ok(!unavailable.clipPreviews?.has(query(source,'review').id));
  assert.deepEqual(readFileSync(join(dir,'namedSets')),bytes);
});

it.each(['periodPair','ownReorder'])('binds period observers and duration shares to verified exclusive Codes in %s', async (fixture) => {
  const {collectReportMetrics} = await import('../reportMetrics');
  const {filterPreview} = await import('../archiveActions');
  const bytes = readFileSync(join(dir,fixture));
  const original = readFamily(bytes, 'Pair');
  const working = structuredClone(original);
  const { reportProjection, withLabelReadouts } = await import('../reportProjection');
  working.buttons[0].name='Updated "A"';
  const chart=working.buttons.find(b=>b.scriptIdentifier==='fractions')!;
  chart.reportChartView={style:'stackedBar',labels:'share',xAxis:'Period'};
  const plotted:unknown=JSON.parse(JSON.stringify(createCodeWindowFilePayload(working)));
  if (!isCodeWindowFilePayload(plotted)) throw Error('chart save');
  assert.equal(plotted.version,8);
  assert.ok(bindDirect(original,plotted.layout));
  assert.ok(reportProjection(plotted.layout,original).metrics?.has(chart.id));
  assert.ok(!reportProjection(plotted.layout).passive);
  const changed=structuredClone(plotted.layout);
  changed.buttons.find(b=>b.id===chart.id)!.scriptSource+='\nSHOW 0';
  assert.equal(bindDirect(original,changed),undefined);
  assert.ok(!reportProjection(changed,original).passive);
  working.buttons[0].workingShortcut={key:'Shift+U',show:true};
  const cleared=structuredClone(working);
  cleared.buttons[0].workingShortcut={key:null,show:false};
  const clearedSession=bindDirect(original,cleared);
  assert.ok(clearedSession);
  assert.ok(resolveRecordingLayout(cleared,[],undefined,[],[],clearedSession).passive);
  const invalid=structuredClone(working);
  invalid.buttons[0].workingShortcut={key:'Shift+Shift+U',show:true};
  assert.equal(bindDirect(original,invalid),undefined);
  const packet:unknown=JSON.parse(JSON.stringify(createCodeWindowFilePayload(working)));
  if (!isCodeWindowFilePayload(packet)) throw Error('save');
  assert.equal(packet.version,11);
  const {appendWorkingButtons} = await import('../../../../../../types/settings/workingCanvas');
  const extra = ['Local','Camera'].map(id=>({
    id, name:id, type:'action' as const, team:'shared' as const,
    x:0,y:packet.layout.canvasHeight,width:80,height:32,
  }));
  const extended = appendWorkingButtons(packet.layout, {
    ...packet.layout, canvasHeight:packet.layout.canvasHeight+40,
    buttons:[...packet.layout.buttons,...extra],
    buttonLinks:[{id:'manual',type:'start',fromButtonId:'Local',toButtonId:'Camera'}],
  });
  const saved:unknown=JSON.parse(JSON.stringify(createCodeWindowFilePayload(extended)));
  if (!isCodeWindowFilePayload(saved)) throw Error('mixed save');
  assert.ok(!reportProjection(saved.layout).passive);
  const broken=structuredClone(saved.layout);
  broken.buttons.at(-1)!.scriptIdentifier='source';
  assert.ok(!reportProjection(broken,original).passive);
  for (const layout of [original,plotted.layout,packet.layout,extended,saved.layout]) {
    const id=(key:string)=>layout.buttons.find(b=>b.scriptIdentifier===key)!.id;
    const verified=bindDirect(original,layout);
    assert.ok(verified);
    const held=[id('p1')];
    const projection=resolveRecordingLayout(layout,held,undefined,[],[],verified);
    assert.equal(projection.passive?.toggles?.size,2);
    assert.ok(projection.passive?.codes.has(id('source')));
    assert.deepEqual(projection.layout?.buttonLinks,layout.buttonLinks);
    assert.deepEqual(projection.layout?.buttons.map(b=>b.id),layout.buttons.map(b=>b.id));
    assert.ok(!projection.passive?.codes.has('Local'));
    assert.ok(projection.unavailable.has(id('stage')));
    assert.ok(projection.unavailable.has(id('fractions')));
    const row=layout.buttons[0].name;
    const item=(actionName:string,endTime:number,name='Early')=>({
      id:actionName+name,actionName,startTime:0,endTime,memo:'',labels:[{name,group:'Stage'}],
    });
    const items=[item(row,7),item('B',3),item(row,20,'Late')];
    const metrics=collectReportMetrics(projection,items);
    assert.equal(metrics.find(m=>m.buttonId===id('portion'))?.display,'70%');
    const points=metrics.find(m=>m.buttonId===id('fractions'))?.points;
    assert.deepEqual(points?.map(p=>p.value),fixture==='ownReorder'?[30,70]:[70,30]);
    const base=resolveRecordingLayout(layout);
    const label=withLabelReadouts(layout,base,verified);
    assert.equal(label.passive,base.passive);
    assert.equal(label.recordingRoutes,base.recordingRoutes);
    assert.equal(label.actions,base.actions);
    assert.equal(label.unavailable,base.unavailable);
    assert.ok(label.metricDisplays?.has(chart.id));
    assert.ok(label.metricDisplays?.has(id('portion')));
    assert.deepEqual(collectReportMetrics(label,items).find(m=>m.buttonId===id('portion'))?.display,'70%');
    assert.deepEqual(collectReportMetrics(label,items).find(m=>m.buttonId===chart.id)?.points,points);
    assert.equal(withLabelReadouts(layout,base,bindDirect(original,structuredClone(layout))),base);
    const filter=filterPreview(projection.actions,id('slice'),items);
    assert.equal(filter?.row.count,1);
    assert.equal(filter?.movie.count,2);
    const session=verified.session.create();
    assert.ok(session.key(verified.session.controls[0].chord!,2).ok);
    assert.ok(session.key(verified.session.controls[1].chord!,6).ok);
    assert.deepEqual(session.snapshot().map(r=>[r.name,r.start,r.end]),[[row,2,6],['B',6,undefined]]);
    for (const proof of [false,true,bindDirect(original,structuredClone(layout))])
      assert.equal(resolveRecordingLayout(layout,held,undefined,[],[],proof).passive,undefined);
  }
  const mixed=readFamily(readFileSync(join(dir,'periodMixed')),'Mixed');
  assert.equal(resolveRecordingLayout(mixed,[],undefined,[],[],bindDirect(mixed,mixed)).passive,undefined);
  assert.deepEqual(readFileSync(join(dir,fixture)),bytes);
});

it('reads the verified row ID and title across windows, withholding the guarded display until its Code starts',async()=>{
  const writer=load('guardedIdentity').layout;
  const reader=makeNativeDraft(Buffer.from(readFileSync('electron/src/sportscodeWindow/Joint.synthetic.b64','utf8'),'base64'),'Reader').layout;
  const label=reader.buttons.find(b=>b.scriptIdentifier==='contextLabel')!;
  label.scriptSource='$id=CODE ID "Event" IN WINDOW "Draft"\n$label=BUTTON NAME "code2" IN WINDOW "Draft"\nRENAME $id+" "+$label';
  const direct=bindDirect(writer,writer)!;
  const [first,,event]=direct.session.controls;
  const read=(ids:string[])=>writerSignals(writer,ids,[],[],direct)!;
  assert.equal(read([]).read('output','code2'),undefined);
  assert.equal(read([]).read('identifier','Event'),'code2');
  assert.equal(read([]).read('name','code2'),'Event');
  assert.equal(read([first.id]).read('output','code2'),'Event code2 code0');
  const projected=projectLinkedLabels(writer,reader,[],[],[],undefined,direct);
  assert.ok(projected && !projected.unavailable.has(label.id));
  assert.equal(projected.layout?.buttons.find(b=>b.id===label.id)?.labelValue,'code2 Event');
  // A local label group is not an additional archived Code name.
  const {appendWorkingButtons}=await import('../../../../../../types/settings/workingCanvas');
  const extended=appendWorkingButtons(writer,{
    ...writer, canvasHeight:writer.canvasHeight+40,
    buttons:[...writer.buttons,{id:'local',name:'Event',type:'label',team:'shared',
      x:0,y:writer.canvasHeight,width:80,height:32,labelValue:'Won'}],
  });
  const disk:unknown=JSON.parse(JSON.stringify(createCodeWindowFilePayload(extended)));
  if(!isCodeWindowFilePayload(disk))throw Error('save');
  const bound=bindDirect(writer,disk.layout);
  assert.ok(bound);
  const received=projectLinkedLabels(disk.layout,reader,[],[],[],undefined,bound);
  assert.equal(received?.layout?.buttons.find(b=>b.id===label.id)?.labelValue,'code2 Event');
  assert.equal(writerSignals(disk.layout,[],[],[],direct)?.read('identifier','Event'),undefined);
  const changed=structuredClone(writer);
  changed.buttons[2].name='New name';
  const reopened=bindDirect(writer,changed)!;
  const titles=writerSignals(changed,[],[],[],reopened)!;
  assert.equal(titles.read('name','code2'),'New name');
  assert.equal(titles.read('identifier','New name'),'code2');
  assert.equal(titles.read('identifier','Event'),undefined);
  assert.equal(writerSignals(writer,[],[],[])?.read('name','code2'),undefined);
  const ledger=direct.session.create();
  assert.ok(ledger.key(event.chord!,5).ok);
  assert.equal(ledger.snapshot().find(r=>r.id===event.id)?.name,'Event');
  for(const name of ['lateExit','missingIdentity','ambiguousId','renamedSelf']){
    const invalid=load(name);
    assert.equal(invalid.get([])(invalid.controls[2].id),undefined,name);
    assert.equal(invalid.create().press(invalid.controls[2].id,5).ok,false,name);
  }
});

it('requires the complete exclusive group and a unique positive self guard for each writer', () => {
  for (const file of ['ownBroken','ownOpen','ownUnknown']) {
    const group=load(file);
    assert.equal(group.ownLabels.size,0);
    assert.equal(group.create().key(group.controls[0].chord!,3).ok,false);
  }
  const collision=load('ownCollision').layout;
  assert.equal(resolveRecordingLayout(collision,[],undefined,[],[],bindDirect(collision,collision)).passive,undefined);
  const session=load('ownGroup');
  assert.equal(session.ownLabels.size,3);
  for (const [i,name] of ['A','B','Event'].entries()) {
    const plan=planDirect(session,{scope:'test',sessions:{},labels:{},time:5,id:session.controls[i].id},new Map());
    assert.ok(plan?.opening[name]);
    assert.deepEqual(plan.opening[name].trackedLabels, i===2 ? undefined :
      [{group:'Participant',name:'Unit '+i,trackingId:'own'+i}]);
  }
});

it('keeps active-only feedback and window output separate from exclusive row data',()=>{
  const writer=load('ownFeedback').layout;
  const direct=bindDirect(writer,writer)!;
  const id=writer.buttons[0].id;
  const plan=planDirect(direct.session,{scope:'main',sessions:{},labels:{},time:7,id},new Map());
  assert.ok(plan?.opening.A);
  const rendered=presentDirect(resolveRecordingLayout(writer,[id],undefined,[],[],direct),direct,[id],plan.opening);
  const status=rendered.statuses.get(id);
  assert.ok(status?.status==='resolved');
  assert.equal(status.effects.presentation?.output,'Unit 0');
  assert.equal(status.effects.presentation?.color,'rgb(255, 0, 0)');
  assert.equal(plan.opening.A.trackedLabels?.[0].name,'Unit 0');
  const read=(ids:string[])=>writerSignals(writer,ids,[],[],direct)!;
  assert.equal(read([]).read('output','source'),undefined);
  assert.equal(read([id]).read('name','source'),'A');
  assert.equal(read([id]).read('output','source'),'Unit 0');
  assert.equal(read([id]).read('state','A'),'1');
  assert.equal(read([writer.buttons[1].id]).read('output','source'),undefined);
});

it.each(['phases','compactPhases','sideSelection'])('uses the observed period and exclusive phase for independent native labels after reopening %s', async fixture=>{
  const {periodReadings}=await import('../periodLabels');
  const {resolveCodeWindowKeys}=await import('../../../../app/codeWindowKeyBindings');
  const original=readFamily(readFileSync(join(dir,fixture)),'Example');
  const working=structuredClone(original);
  working.buttons.find(b=>b.scriptIdentifier==='side')!.workingShortcut={key:'Alt+H',show:true};
  working.buttons.find(b=>b.scriptIdentifier==='mirror')!.workingShortcut={key:null,show:false};
  working.buttons[0].name='Current side';
  const packet:unknown=JSON.parse(JSON.stringify(createCodeWindowFilePayload(working)));
  if(!isCodeWindowFilePayload(packet)) throw Error('working copy');
  for(const layout of [original,packet.layout]){
    const id=(key:string)=>layout.buttons.find(b=>b.scriptIdentifier===key)!.id;
    const verified=bindDirect(original,layout);
    assert.ok(verified);
    const readings=periodReadings(layout,[
      ...[2,12].map(startTime=>({actionName:'Boundary',startTime,labels:[{name:'Open',group:'Type'}]})),
      ...[5,8,14].map(startTime=>({actionName:'Samples',startTime})),
    ]);
    const view=(keys:string[])=>resolveRecordingLayout(layout,keys.map(id),undefined,[],readings,verified);
    const label=(v:ReturnType<typeof view>,key:string)=>{
      const keys=resolveCodeWindowKeys(v.layout!.buttons.filter(b=>!v.unavailable.has(b.id)),[]);
      const b=[...keys.groups.values()].flat().find(x=>x.id===id(key)) ??
        keys.manuals.find(x=>x.button.id===id(key))?.button;
      return b && [b.name,b.labelValue];
    };
    const active=view(['source','p1']);
    const shown=(keys:string[])=>presentDirect(view(keys),verified,keys.map(id),
      Object.fromEntries(keys.filter(k=>k==='source'||k==='second').map(k=>[k,{startTime:5,source:{buttonId:id(k)}}])));
    const side=shown(['source']);
    const other=shown(['second']);
    const effects=(v:ReturnType<typeof view>,key:string)=>{
      const r=v.statuses.get(id(key));
      return r?.status==='resolved'?r.effects:undefined;
    };
    assert.deepEqual(label(side,'side'),[layout.buttons[0].name,'Entry']);
    assert.deepEqual(label(other,'side'),['B','Exit']);
    if(layout===original) assert.deepEqual(label(other,'mirror'),['Original','A']);
    else {
      assert.equal(label(other,'mirror'),undefined);
      assert.ok(!other.unavailable.has(id('mirror')));
      const bindings=resolveCodeWindowKeys(other.layout!.buttons.filter(b=>!other.unavailable.has(b.id)),[]);
      assert.equal(bindings.manuals.find(e=>e.button.id===id('side'))?.key,'Alt+H');
      assert.ok(![...bindings.groups.values()].flat().some(b=>b.id===id('side')));
      const restored=structuredClone(layout);
      for(const b of restored.buttons) delete b.workingShortcut;
      const proof=bindDirect(original,restored)!;
      const held=[id('source')];
      const again=presentDirect(resolveRecordingLayout(restored,held,undefined,[],readings,proof),
        proof,held,{A:{startTime:5,source:{buttonId:id('source')}}});
      assert.deepEqual(label(again,'mirror'),['Original','Current side']);
      assert.deepEqual(label(again,'side'),['Current side','Entry']);
      const edited=structuredClone(layout);
      edited.buttons.find(b=>b.id===id('side'))!.scriptSource='RENAME "Replaced"';
      assert.equal(bindDirect(original,edited),undefined);
    }
    assert.equal(effects(side,'side')?.presentation?.opacity,1);
    assert.equal(label(shown([]),'side'),undefined);
    assert.equal(label(shown([]),'mirror'),undefined);
    assert.equal(label(presentDirect(view(['source']),verified,[id('source')],
      {A:{startTime:1,source:{buttonId:id('source')},labelGate:'blocked'}}),'side'),undefined);
    assert.equal(label(view([]),'side'),undefined);
    assert.equal(label(shown(['source','second']),'side'),undefined);
    assert.equal(label(resolveRecordingLayout(layout,[id('source')]),'side'),undefined);
    // The ordinary immutable name remains readable even without link authority.
    if(layout===original) assert.deepEqual(label(resolveRecordingLayout(layout),'mirror'),['Original','A']);
    assert.equal(effects(side,'sideLight')?.presentation?.output,'1');
    assert.equal(effects(other,'sideLight')?.presentation?.output,'0');
    for (const key of ['sideLight','periodLight','missingLight','unmatched','unknownSide'])
      assert.ok(active.unavailable.has(id(key)),key);
    for (const key of ['visualOnly','bypass']) {
      for (const v of [side,shown(['source','p1']),shown(['second','p1'])]) {
        assert.ok(v.unavailable.has(id(key)));
        assert.equal(label(v,key),undefined);
      }
    }
    assert.equal(effects(active,'missingLight')?.presentation?.output,undefined);
    assert.equal(label(side,'together'),undefined);
    assert.equal(label(view(['second','p1']),'together'),undefined);
    if(fixture==='sideSelection'){
      assert.equal(active.passive,undefined);
      assert.equal(label(active,'picked'),undefined);
      assert.equal(label(active,'together'),undefined);
      assert.equal(effects(active,'periodLight')?.presentation?.output,undefined);
      continue;
    }
    assert.equal(effects(active,'periodLight')?.presentation?.output,'1');
    assert.equal(effects(side,'periodLight')?.presentation?.output,'0');
    for(const key of ['p1','p2'])
      assert.deepEqual(label(view(['source',key]),'together'),['Joint',layout.buttons[0].name+' phase']);
    assert.equal(active.passive?.toggles?.size,2);
    assert.deepEqual(label(active,'numbered'),[layout.buttons[0].name+' 2','2. Wide']);
    assert.deepEqual(label(active,'picked'),['Opening','Win']);
    assert.deepEqual(label(active,'groupOnly'),['Start','Waiting']);
    assert.deepEqual(label(view(['second','p2']),'numbered'),['B 0','2. Wide']);
    assert.deepEqual(label(view(['second','p2']),'picked'),['Closing','Loss']);
    assert.equal(label(view(['source','second']),'numbered'),undefined);
    assert.equal(label(view(['p1','p2','source']),'picked'),undefined);
    assert.equal(label(view(['source']),'picked'),undefined);
    const idle=view(['p1']);
    assert.equal(label(idle,'numbered'),undefined);
    const blocked=resolveRecordingLayout(layout,[id('p1'),layout.buttons[2].id],undefined,[],readings,verified);
    for (const key of ['picked','groupOnly']) {
      for (const noRecipient of [idle,blocked]) {
        assert.ok(noRecipient.waiting.has(id(key)));
        assert.equal(label(noRecipient,key),undefined);
      }
    }
    if (fixture==='compactPhases') {
      assert.equal(layout.buttons[0].nativeOrigin?.blockLabelsUnlessLastDown,true);
      const first={startTime:1,source:{buttonId:id('source')},labelGate:'last' as const};
      const last={startTime:2,source:{buttonId:layout.buttons[2].id},labelGate:'blocked' as const};
      const expired={...first,labelGate:'blocked' as const};
      const project=(sessions:Parameters<typeof resolveRecordingLayout>[7])=>
        resolveRecordingLayout(layout,[id('p1'),...Object.values(sessions!).map(s=>s.source!.buttonId)],
          undefined,[],readings,verified,undefined,sessions);
      assert.deepEqual(label(project({first}),'picked'),['Opening','Win']);
      for (const gated of [project({expired,last}),project({expired})]) {
        for (const key of ['numbered','picked','groupOnly']) {
          assert.ok(gated.waiting.has(id(key)));
          assert.equal(label(gated,key),undefined);
        }
      }
    }
    for (const key of ['numbered','picked','groupOnly']) {
      assert.ok(active.observedLabels?.has(id(key)));
      assert.equal(label(resolveRecordingLayout(layout,[id('source'),id('p1')],undefined,[],readings),key),undefined);
    }
  }
});

it('retains the live snapshot only when the direct event leaves all recording fields intact',()=>{
  const current={A:{
    teamName:'',startTime:1,leadTimeSeconds:0,lagTimeSeconds:4,activateTargets:[],activateTargetColors:{},
    automatic:{deadline:5,duration:4,extendOnRepeat:true},ungroupedLabels:['First'],
  }};
  const row={name:'A',id:'a',start:1,timer:{deadline:5,lag:4,extend:true},
    labels:[{group:'',value:'First'},{group:'Side',value:'Right'}]};
  assert.equal(withChanges(current,[row]),current);
  const extended=withChanges(current,[{...row,timer:{...row.timer,deadline:7}}]);
  assert.equal(extended.A.automatic?.deadline,7);
  assert.equal(current.A.automatic.deadline,5);
  const changed=withChanges(current,[{...row,labels:[{group:'',value:'Second'}]}]);
  assert.deepEqual(changed.A.ungroupedLabels,['Second']);
  assert.deepEqual(current.A.ungroupedLabels,['First']);
  assert.notEqual(withChanges(current,[{...row,end:5}]),current);
});

it('keeps the original link attestation across Inspector layout and stroke changes only', async () => {
  const { recordCanvasEdit } =
    await import('../../../../../../types/settings/workingAppearance');
  const original = readFamily(
    readFileSync(join(dir, 'compactPhases')),
    'Example',
  );
  const next = structuredClone(original);
  const first = next.buttons[0];
  first.width = 55;
  first.height = 21;
  first.workingAppearance = {
    stroke: '#1100aa',
    locked: true,
    showTitle: false,
  };
  assert.equal(bindDirect(original, next), undefined);
  const moved = recordCanvasEdit(original, next);
  const doc = JSON.parse(JSON.stringify(createCodeWindowFilePayload(moved)));
  assert.ok(isCodeWindowFilePayload(doc));
  assert.ok(bindDirect(original, doc.layout)?.controlled.has(first.id));
  const b = doc.layout.buttons[0];
  assert.ok(b.workingAppearance?.originalFrame);
  const change = (patch: object) => ({
    ...doc.layout,
    buttons: [{ ...b, ...patch }, ...doc.layout.buttons.slice(1)],
  });
  for (const patch of [
    { scriptIdentifier: 'replaced' },
    { scriptSource: 'SHOW 0' },
    { id: 'new' },
    { nativeOrigin: { ...b.nativeOrigin, kind: 99 } },
    {
      workingAppearance: {
        ...b.workingAppearance,
        originalFrame: { ...b.workingAppearance.originalFrame, x: b.x + 1 },
      },
    },
    { width: original.canvasWidth + 1 },
  ])
    assert.equal(bindDirect(original, change(patch)), undefined);
  for (const bad of [
    { stroke: 'url(file:)' },
    { locked: 1 },
    { actionTypeRaw: 1 },
    { fontSize: 1000 },
    { originalFrame: { x: 0, y: 0, width: 0, height: 0 } },
  ]) {
    const layout = change({
      workingAppearance: { ...b.workingAppearance, ...bad },
    });
    assert.equal(bindDirect(original, layout), undefined);
    assert.equal(isCodeWindowFilePayload({ ...doc, layout }), false);
  }
});

it('keeps a separate STCW graph across edits without feeding its live rows into an archived transition', async () => {
  const { appendWorkingButtons, removeCanvasButtons } =
    await import('../../../../../../types/settings/workingCanvas');
  const original = readFamily(readFileSync(join(dir, 'normal')), 'Test');
  const makeLocal = (id: string) => ({
    type: 'action' as const, team: 'shared' as const, id, name: id,
    x: 0, y: original.canvasHeight, width: 80, height: 32,
    workingAppearance: { locked: false, stroke: '#113355' },
  });
  const first = { ...makeLocal('extra'),hotkey:'K' };
  const second = { ...makeLocal('also'), x: 85 };
  const link = { id:'added', fromButtonId:first.id, toButtonId:second.id, type:'start' as const };
  const layout = appendWorkingButtons(original,{
    ...original, canvasHeight: original.canvasHeight+48,
    buttons: [...original.buttons,first,second], buttonLinks:[link],
  });
  const doc = JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
  assert.equal(doc.version,7);
  assert.ok(isCodeWindowFilePayload(doc));
  const direct=bindDirect(original,doc.layout)!;
  assert.equal(direct.session.controls.length, original.buttons.length);
  assert.equal(direct.controlled.has(first.id),false);
  const ref=original.nativeDraft!.links[0].ref;
  const changed=editWorkingLink(layout,ref,direct.session.workingChoices.get(ref)!,'on')!;
  const saved=JSON.parse(JSON.stringify(createCodeWindowFilePayload(changed)));
  assert.ok(isCodeWindowFilePayload(saved));
  assert.equal(saved.version,12);
  assert.equal(removeCanvasButtons(changed,[original.buttons[0].id]),changed);
  assert.equal(bindDirect(original,saved.layout)?.controlled.has(first.id),false);
  assert.equal(bindDirect(original,{...changed,buttonLinks:[{...link,toButtonId:original.buttons[0].id}]}),undefined);
  const [a,b,trigger]=direct.session.controls;
  const scope='owner';
  const row = { source:{scope,buttonId:first.id}, teamName:'',startTime:7,leadTimeSeconds:0,
    lagTimeSeconds:0,activateTargets:[],activateTargetColors:{},
    automatic:{deadline:22,duration:15,extendOnRepeat:false} };
  const plan=planDirect(direct.session,{scope,id:trigger.id,time:12,
    sessions:{ A:{ ...row,source:{scope,buttonId:a.id},automatic:undefined },extra:row },
    labels:{ extra:{Outcome:'Held'} }},new Map())!;
  assert.deepEqual(plan.prior.map(r=>[r.id,r.end,r.labels]),[[a.id,12,[{group:'Group',value:'Before'}]]]);
  assert.deepEqual(plan.added.find(r=>r.id===b.id)?.labels,[{group:'Group',value:'After'}]);
  assert.equal(withChanges({extra:row},plan.added,plan.opening).extra,row);
  const removed = removeCanvasButtons(doc.layout,[first.id,second.id]);
  assert.deepEqual(removed,JSON.parse(JSON.stringify(original)));
  assert.ok(bindDirect(original,removed));
  const { recordCanvasEdit } = await import('../../../../../../types/settings/workingAppearance');
  const moved = recordCanvasEdit(layout,{
    ...layout,
    buttons: layout.buttons.map(button => button.id===a.id
      ? {...button,y:original.canvasHeight,height:30} : button),
  });
  const expanded = removeCanvasButtons(moved,[first.id,second.id]);
  assert.equal(expanded.canvasHeight,layout.canvasHeight);
  assert.ok(bindDirect(original,expanded)?.controlled.has(a.id));
  assert.equal(bindDirect(original,{...expanded,canvasHeight:original.canvasHeight+10}),undefined);
  const local = (patch:object)=>[...original.buttons,{...first,...patch},second];
  for (const patch of [
    {workingCanvasBaseHeight:undefined}, {workingCanvasBaseHeight:original.canvasHeight+1},
    {buttons:local({name:original.buttons[0].name})},
    {buttons:local({id:a.id})}, {buttons:local({scriptSource:'SHOW 1'})},
    {buttons:local({scriptIdentifier:'p'})}, {buttons:local({type:'toggle'})},
    {buttons:local({nativeOrigin:original.buttons[0].nativeOrigin})},
    {buttons:local({workingAppearance:{locked:'no'}})},
    {buttonLinks:[{...link,toButtonId:a.id}]}, {buttonLinks:[{...link,type:'sequence' as const}]},
    {buttons:layout.buttons.slice(1)}, {buttons:[...layout.buttons].reverse()},
    {nativeDraft:{...layout.nativeDraft!,links:layout.nativeDraft!.links.slice(1)}},
  ]) assert.equal(bindDirect(original,{...layout,...patch}),undefined);
});

it('edits only an attested operation and retains the archived direction across a real file boundary', () => {
  const original=readFamily(readFileSync(join(dir,'normal')),'Draft');
  const untouched=structuredClone(original);
  const source=bindDirect(original,original)!;
  const [a,b,event]=source.session.controls;
  const [pair,stop,start,before]=original.nativeDraft!.links;
  const choice=source.session.workingChoices.get(pair.ref)!;
  assert.equal(choice?.original,'exclusive');
  function save(effect:WorkingEffect){
    const layout=editWorkingLink(original,pair.ref,choice,effect)!;
    const doc=JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
    assert.equal(doc.version,12);
    assert.ok(isCodeWindowFilePayload(doc));
    assert.ok(!isCodeWindowFilePayload({...doc,version:4}));
    assert.deepEqual(doc.layout.nativeDraft,JSON.parse(JSON.stringify(original.nativeDraft)));
    assert.equal(bindDirect(undefined,doc.layout),undefined);
    return doc.layout as typeof layout;
  }
  for(const effect of ['disabled','on','off'] as const){
    const current=save(effect);
    const bound=bindDirect(original,current)!;
    assert.ok(bound.controlled.has(a.id)&&bound.controlled.has(b.id));
    for(const keyboard of [false,true]){
      const l=bound.session.create();
      const push=(control:typeof a,t:number)=>assert.ok((keyboard?l.key(control.chord!,t):l.press(control.id,t)).ok);
      if(effect!=='on')push(b,1);
      push(a,4);
      const rows=l.snapshot();
      assert.deepEqual(rows.map(r=>[r.id,r.start,r.end]),effect==='on'?
        [[a.id,4,undefined],[b.id,4,undefined]]:[[b.id,1,effect==='off'?4:undefined],[a.id,4,undefined]]);
    }
    const reset=editWorkingLink(current,pair.ref,choice,'exclusive')!;
    assert.equal(reset.workingLinks,undefined);
    assert.equal(createCodeWindowFilePayload(reset).version,4);
    const restored=bindDirect(original,reset)!.session;
    assert.equal(restored.edges.filter(e=>e.kind==='exclusive').length,1);
    const l=restored.create();
    assert.ok(l.press(a.id,1).ok && l.key(b.chord!,2).ok && l.press(a.id,3).ok);
    assert.deepEqual(l.snapshot().map(r=>r.end),[2,3,undefined]);
  }
  const changes=source.session.workingChoices;
  assert.equal(changes.get(stop.ref)?.original,'off');
  assert.equal(changes.get(start.ref)?.original,'on');
  const invalid=editWorkingLink(original,stop.ref,changes.get(stop.ref)!,'on')!;
  assert.equal(bindDirect(original,invalid),undefined);
  const label=changes.get(before.ref)!;
  assert.equal(editWorkingLink(original,before.ref,label,'exclusive'),undefined);
  const muted=editWorkingLink(original,before.ref,label,'disabled')!;
  const state=bindDirect(original,muted)!.session.create();
  assert.ok(state.key(a.chord!,1).ok && state.press(event.id,9).ok);
  assert.deepEqual(state.snapshot().find(r=>r.id===a.id)?.labels,[]);
  assert.equal(state.snapshot().find(r=>r.id===b.id)?.labels[0].value,'After');
  assert.deepEqual(original,untouched);
});

it('keeps opaque, scripted and scoped components immutable and rejects damaged overrides',()=>{
  for(const name of ['group','unsupported','compactPhases']){
    const raw=readFamily(readFileSync(join(dir,name)),'Draft');
    assert.equal(bindDirect(raw,raw)!.session.workingChoices.size,0,name);
    const edge=raw.nativeDraft!.links[0];
    assert.equal(bindDirect(raw,{...raw,workingLinks:[{ref:edge.ref,kind:edge.kind,from:edge.from,to:edge.to,effect:'disabled'}]}),undefined);
  }
  const raw=readFamily(readFileSync(join(dir,'normal')),'Draft');
  const ref=raw.nativeDraft!.links[0].ref;
  const next=editWorkingLink(raw,ref,bindDirect(raw,raw)!.session.workingChoices.get(ref)!,'disabled')!;
  const change=next.workingLinks![0];
  for(const list of [[],[change,change],[{...change,kind:3}],[{...change,to:change.from}],[{...change,effect:'skip'}],[{...change,script:'unknown'}]]){
    const doc={...createCodeWindowFilePayload(next),layout:{...next,workingLinks:list}};
    assert.ok(!isCodeWindowFilePayload(doc));
    assert.equal(bindDirect(raw,doc.layout as typeof raw),undefined);
  }
});

it('applies edited timing and guards only after checking the original graph and restores without replacing native flags',async()=>{
  const {originalBehavior}=await import('../workingBehavior');
  const source=readFamily(readFileSync(join(dir,'normal')),'Test');
  const pristine=structuredClone(source);
  const [a,b,event,before,after]=source.buttons;
  const bound=bindDirect(source,source)!;
  const choices=bound.session.workingChoices;
  const base=originalBehavior(source,a,choices);
  assert.ok(base && 'lead' in base);
  const changed={...base,lead:1.25,lag:2.5,extend:true,labels:'blocked' as const,protect:true,populate:true};
  const doc=JSON.parse(JSON.stringify(createCodeWindowFilePayload({
    ...source,buttons:[{...a,workingBehavior:changed},...source.buttons.slice(1)],
  })));
  assert.equal(doc.version,13);
  assert.ok(isCodeWindowFilePayload(doc));
  assert.equal(isCodeWindowFilePayload({...doc,version:4}),false);
  const layout=doc.layout;
  const direct=bindDirect(source,layout)!;
  assert.ok(direct);
  const controls=direct.session.controls;
  for(const viaKey of [false,true]){
    const state=direct.session.create();
    for(const t of [5,6])assert.ok((viaKey?state.key(controls[0].chord!,t):state.press(a.id,t)).ok);
    assert.equal(state.snapshot()[0].start,3.75);
    assert.equal(state.snapshot()[0].timer?.deadline,8.5);
    assert.ok(state.press(before.id,7).ok);
    assert.deepEqual(state.snapshot()[0].labels,[]);
    assert.ok(state.press(b.id,8).ok);
    assert.equal(state.snapshot()[0].end,8);
  }
  const plan=planDirect(direct.session,{id:a.id,scope:'owner',time:5,sessions:{},labels:{}},new Map())!;
  assert.equal(plan.opening.A.blockDeactivateAll,true);
  assert.equal(plan.opening.A.labelGate,'blocked');
  assert.equal(plan.opening.A.leadTimeSeconds,1.25);
  assert.equal(plan.opening.A.automatic?.deadline,7.5);
  assert.equal(direct.session.layout.buttons[0].nativeOrigin?.populateTimeline,true);
  assert.deepEqual(layout.nativeDraft,JSON.parse(JSON.stringify(source.nativeDraft)));
  assert.deepEqual(layout.buttons[0].nativeOrigin,JSON.parse(JSON.stringify(a.nativeOrigin)));
  assert.equal(bindDirect(undefined,layout),undefined);
  assert.ok(resolveRecordingLayout(layout).unavailable.has(a.id));
  for(const patch of [{lead:-1},{extend:1},{lag:null},{lag:0},{labels:'unknown'},{execute:true}]){
    const broken: typeof doc = structuredClone(doc);
    Object.assign(broken.layout.buttons[0].workingBehavior!,patch);
    assert.equal(isCodeWindowFilePayload(broken),false);
    assert.equal(bindDirect(source,broken.layout),undefined);
  }
  assert.equal(bindDirect(source,{...source,buttons:[a,b,event,before,{...after,workingBehavior:{before:true}}]}),undefined);
  const label={...before,workingBehavior:{before:false}};
  const transition={...source,buttons:[a,b,event,label,after]};
  assert.equal(bindDirect(source,transition),undefined); // two values in one group at the same time
  const edge=source.nativeDraft!.links.find(e=>e.to===after.nativeOrigin!.ref)!;
  const compatible=editWorkingLink(transition,edge.ref,choices.get(edge.ref)!,'disabled')!;
  const reopened=JSON.parse(JSON.stringify(createCodeWindowFilePayload(compatible)));
  assert.ok(isCodeWindowFilePayload(reopened));
  const restored=bindDirect(source,reopened.layout)!.session.create();
  assert.ok(restored.press(a.id,1).ok && restored.press(event.id,9).ok);
  assert.deepEqual(restored.snapshot().find(r=>r.id===a.id)?.labels,[]);
  assert.equal(restored.snapshot().find(r=>r.id===b.id)?.labels[0].value,before.name);
  assert.deepEqual(source,pristine);
});

it('never repairs unknown timing using STCW settings or activates a script by editing timing',()=>{
  const raw=readFamily(readFileSync(join(dir,'normal')),'Test');
  const w={lead:2,lag:null,extend:false,labels:'allow' as const,protect:false,populate:true};
  const original={...raw,nativeDraft:{...raw.nativeDraft!,links:[]}};
  const single={...original,buttons:[{...raw.buttons[0],workingBehavior:w}]};
  const view=(verified:boolean)=>resolveRecordingLayout(single,[],undefined,[],[],verified);
  assert.ok(view(false).unavailable.has(single.buttons[0].id));
  assert.equal(view(true).layout?.buttons[0].leadTimeSeconds,2);
  const damaged=structuredClone(single);
  damaged.buttons[0].nativeOrigin!.sourceTiming!.lagEnabled=undefined;
  assert.ok(resolveRecordingLayout(damaged,[],undefined,[],[],true).unavailable.has(single.buttons[0].id));
  const scripted=readFamily(readFileSync(join(dir,'unsupported')),'Test');
  const modified={...scripted,buttons:[{...scripted.buttons[0],workingBehavior:w},...scripted.buttons.slice(1)]};
  assert.equal(bindDirect(scripted,modified),undefined);
});

it('separates a local switch, marker and scoped finish from the original on disk', async () => {
  const {appendWorkingButtons} = await import('../../../../../../types/settings/workingCanvas');
  const original = readFamily(readFileSync(join(dir,'normal')), 'Test');
  const snapshot = JSON.stringify(original);
  const codes = ['phase','event','rest'].map((id,i)=>({
    id, name:id, type:'action' as const, team:'shared' as const,
    x:0,y:original.canvasHeight+i*40,width:80,height:32,
  }));
  const marker = {...codes[0],id:'open',name:'State',type:'label' as const,labelValue:'New',y:original.canvasHeight+120};
  const finish = {...marker,id:'finish',name:'Outcome',labelValue:'Won',labelTargetMode:'linked' as const,y:marker.y+40};
  const layout = appendWorkingButtons(original, {
    ...original,canvasHeight:original.canvasHeight+200,
    buttons:[...original.buttons,...codes,marker,finish],
    buttonLinks:[
      {id:'s',fromButtonId:'phase',toButtonId:'event',type:'start'},
      {id:'x',fromButtonId:'rest',toButtonId:'phase',type:'exclusive'},
      {id:'l',fromButtonId:'event',toButtonId:'open',type:'label-after'},
      {id:'f',fromButtonId:'finish',toButtonId:'event',type:'deactivate'},
    ]
  });
  const saved = JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
  assert.ok(isCodeWindowFilePayload(saved));
  const session=bindDirect(original,saved.layout)!;
  assert.equal(session.controlled.size,bindDirect(original,original)!.controlled.size);
  assert.equal(session.controlled.has('phase'),false);
  for (const id of [original.buttons[0].id,'phase','rest','missing']) {
    const altered: typeof saved=structuredClone(saved);
    altered.layout.buttonLinks![0].toButtonId=id;
    assert.equal(isCodeWindowFilePayload(altered),false);
    assert.equal(bindDirect(original,altered.layout),undefined);
  }
  assert.equal(JSON.stringify(original),snapshot);
});


it('retains an unlinked verified period program after authoring without treating legacy mixtures as verified', async()=>{
  const {appendWorkingButtons} = await import('../../../../../../types/settings/workingCanvas');
  const {reportProjection} = await import('../reportProjection');
  const original=readFamily(readFileSync(join(dir,'periodFilter')),'Unlinked');
  assert.equal(original.nativeDraft?.links.length,0);
  const extra={id:'camera', name:'Camera',type:'action' as const,team:'shared' as const,
    x:0,y:original.canvasHeight,width:80,height:32};
  const row=original.buttons.find(b=>b.scriptIdentifier==='source')!;
  const localLabel={...extra,id:'outcome',name:row.name,type:'label' as const,labelValue:'Won'};
  const next={...original,buttons:[...original.buttons,extra,localLabel],canvasHeight:original.canvasHeight+40};
  const mixed=appendWorkingButtons(original,next);
  const saved:unknown=JSON.parse(JSON.stringify(createCodeWindowFilePayload(mixed)));
  if(!isCodeWindowFilePayload(saved)) throw Error('save');
  const p=original.buttons.find(b=>b.scriptIdentifier==='p1')!.id;
  const reader=makeNativeDraft(Buffer.from(readFileSync('electron/src/sportscodeWindow/Joint.synthetic.b64','utf8'),'base64'),'Reader').layout;
  const label=reader.buttons.find(b=>b.scriptIdentifier==='contextLabel')!;
  label.scriptSource='$id=CODE ID "A" IN WINDOW "Unlinked"\n$label=BUTTON NAME "source" IN WINDOW "Unlinked"\nRENAME $id+" "+$label';
  for(const layout of [original,mixed,saved.layout]){
    const proof={standalone:layout};
    const signals=writerSignals(layout,[row.id],[],[],proof);
    assert.equal(signals?.read('identifier',row.name),'source');
    assert.equal(signals?.read('name','source'),'A');
    assert.equal(signals?.read('state',row.name),'1');
    assert.equal(signals?.read('output','source'),undefined);
    assert.equal(writerSignals(layout,[extra.id],[],[],proof)?.read('state',row.name),'0');
    assert.equal(signals?.read('state','Camera'),undefined);
    const received=projectLinkedLabels(layout,reader,[row.id],[],[],undefined,proof);
    assert.equal(received?.layout?.buttons.find(b=>b.id===label.id)?.labelValue,'source A');
    const model=reportProjection(layout,original);
    assert.ok(model.actions?.switches.has(p));
    assert.ok(model.passive?.toggles?.has(p));
    assert.ok(!model.passive?.codes.has(extra.id));
  }
  assert.equal(writerSignals(saved.layout,[],[],[])?.read('state',row.name),undefined);
  assert.equal(writerSignals(saved.layout,[],[],[],{standalone:mixed})?.read('state',row.name),undefined);
  assert.ok(!reportProjection(next,original).passive);
  assert.ok(!reportProjection(saved.layout).passive);
  const changed=structuredClone(saved.layout);
  changed.buttons[0].scriptSource='PUSH BUTTON UP';
  assert.ok(!reportProjection(changed,original).passive);
});
