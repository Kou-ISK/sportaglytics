import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { isCodeWindowFilePayload } from '../gateways/codeWindowRuntimeFileGateway';
import { resolveRecordingLayout } from './nativeRecordingEdges';

const bytes = Buffer.from(
  readFileSync(
    'electron/src/sportscodeWindow/push-group.synthetic.b64',
    'utf8',
  ),
  'base64',
);

function draft() {
  const saved = JSON.stringify(makeNativeDraft(bytes, 'Synthetic'));
  const copy: unknown = JSON.parse(saved);
  if (!isCodeWindowFilePayload(copy)) throw Error('invalid group');
  const layout = copy.layout;
  const button = (id: string) =>
    layout.buttons.find((b) => b.scriptIdentifier === id)!;
  return { layout, button, saved };
}

it('rebuilds independent ID groups across saved order, label names and a display-only self count', () => {
  const { layout, button } = draft();
  expect(layout.nativeDraft?.links).toEqual([]);
  expect(layout.nativeDraft?.archiveProfile?.outerVersion).toBe(100000);
  button('begin7').name = 'New title';
  layout.buttons.reverse();
  const before = JSON.stringify(layout);
  const view = resolveRecordingLayout(layout);
  expect(view.unavailable.size).toBe(0);
  expect(view.recordingRoutes?.size).toBe(3);
  for (const [source, effect, receiver, second] of [
    ['begin7', 'activate', 'angle2', 'angle1'],
    ['close4', 'deactivate', 'def2', 'def1'],
    ['tag8', 'activate-label', 'how', 'who'],
  ])
    expect(view.recordingRoutes?.get(button(source).id)).toEqual({
      source: 'code',
      effect,
      targetId: button(receiver).id,
      additionalTargetIds: [button(second).id],
    });
  expect(JSON.stringify(layout)).toBe(before);
});

it('does not run the rest of a recognized group on a conflicting or uncertain receiver', () => {
  for (const fault of [
    'role',
    'row',
    'mixed',
    'count',
    'id',
    'timed',
    'unknown-edge',
    'chained',
    'missing-field',
  ]) {
    const { layout, button } = draft();
    const x = button('angle2');
    if (fault === 'role') x.nativeOrigin!.role = 'unsupported';
    if (fault === 'row') x.name = button('angle1').name;
    if (fault === 'id') x.scriptIdentifier = button('angle1').scriptIdentifier;
    if (fault === 'mixed')
      x.scriptSource = x.scriptSource!.replace('DOWN', 'UP');
    if (fault === 'count') button('begin7').scriptSource += '\nUNSUPPORTED';
    if (fault === 'chained')
      button('def1').scriptSource =
        'IF (BUTTON #"angle2" STATE=1, PUSH BUTTON UP)';
    if (fault === 'missing-field')
      layout.nativeDraft!.omittedScriptFields.push('unknown');
    if (fault === 'timed')
      x.nativeOrigin!.sourceTiming = {
        customLeadEnabled: true,
        customLeadSeconds: 0,
        lagEnabled: true,
        lagReactive: false,
        lagSeconds: 3,
      };
    if (fault === 'unknown-edge')
      layout.nativeDraft!.links.push({
        from: x.nativeOrigin!.ref,
        to: button('def2').nativeOrigin!.ref,
        ref: 923,
        kind: 1,
        unresolved: false,
      });
    const view = resolveRecordingLayout(layout);
    expect(view.recordingRoutes?.has(button('begin7').id), fault).not.toBe(
      true,
    );
    expect(view.unavailable.has(button('angle1').id), fault).toBe(true);
    expect(view.unavailable.has(x.id), fault).toBe(true);
  }
});

it('blocks ambiguous label writes and mixed Code/Label effects without touching independent groups', () => {
  for (const fault of ['same-group', 'early', 'mixed']) {
    const { layout, button } = draft();
    const target = button('who');
    if (fault === 'same-group')
      target.nativeOrigin!.secondaryName =
        button('how').nativeOrigin!.secondaryName;
    if (fault === 'early')
      target.nativeOrigin!.applyLabelBeforeDeactivations = true;
    if (fault === 'mixed') button('angle1').scriptSource = target.scriptSource;
    const view = resolveRecordingLayout(layout);
    expect(view.recordingRoutes?.has(button('tag8').id)).not.toBe(true);
    expect(view.unavailable.has(button('how').id)).toBe(true);
    expect(view.unavailable.has(target.id)).toBe(true);
    expect(view.recordingRoutes?.has(button('close4').id)).toBe(true);
  }
});

it('refuses unbound or unused aliases, repeated statements, invalid delays and unsupported script tails', () => {
  const state = '$gate = BUTTON #"begin7" STATE';
  const command = 'IF ($gate=1, PUSH BUTTON DOWN)';
  for (const script of [
    command,
    state + '\n' + state + '\n' + command,
    state + '\nIF (BUTTON #"begin7" STATE=1, PUSH BUTTON DOWN)',
    state + '\n' + command + '\nEXIT',
    state + '\n' + command.replace('DOWN', 'DOWN WITH DELAY 0'),
    state + '\n' + command.replace('=1', '=0'),
    state.replace('#', '') + '\n' + command,
    (state + '\n' + command).replaceAll('$gate', '$THIS_BUTTON'),
  ]) {
    const { layout, button } = draft();
    button('angle2').scriptSource = script;
    const view = resolveRecordingLayout(layout);
    expect(view.unavailable.has(button('angle2').id)).toBe(true);
  }
});

it('schedules a delayed sibling alongside the immediate start while preserving unrelated groups', () => {
  const { layout, button } = draft();
  const x = button('angle2');
  x.scriptSource = x.scriptSource!.replace('DOWN', 'DOWN WITH DELAY 1');
  const view = resolveRecordingLayout(layout);
  expect(view.recordingRoutes?.get(button('begin7').id)).toMatchObject({
    effect: 'sequence', steps: [
      { targetId: button('angle1').id, down: true, seconds: 0 },
      { targetId: x.id, down: true, seconds: 1 },
    ],
  });
  expect(view.recordingRoutes?.get(button('close4').id)?.effect).toBe('deactivate');
  expect(view.recordingRoutes?.get(button('tag8').id)?.effect).toBe('activate-label');
});

it('orders independent delayed UP/DOWN by the numeric deadline, never by archive order',()=>{
 const {layout,button}=draft();
 const early=button('angle1');
 const late=button('angle2');
 early.scriptSource=early.scriptSource!.replace('DOWN','DOWN WITH DELAY 0.25');
 const source=late.scriptSource!;
 const select=(value:string)=>{
   late.scriptSource=source.replace('DOWN','UP WITH DELAY '+value);
   return resolveRecordingLayout(layout).recordingRoutes?.get(button('begin7').id);
 };
 expect(select('3.0')).toMatchObject({effect:'sequence',steps:[
   {targetId:early.id,down:true,seconds:0.25},{targetId:late.id,down:false,seconds:3},
 ]});
 expect(select('0.250')).toBeUndefined();
 for(const s of ['0','0.000','-1','1e4','86400.1','0.0000001'])
   expect(select(s)).toBeUndefined();
});
