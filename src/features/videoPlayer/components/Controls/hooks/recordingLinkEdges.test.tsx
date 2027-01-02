/* @vitest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { CodeWindowButton } from '../../../../../types/settings/coreTypes';
import type { EffectiveLink } from '../effectiveLinks';
import { useActiveRecordings } from './useActiveRecordings';
import { useCodePanelInteractions } from './useCodePanelInteractions';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import { useLabelSelections } from './useLabelSelections';
import { useRecordingCompletion } from './useRecordingCompletion';

const code = (id: string, name: string): CodeWindowButton => ({
  id, name, type: 'action', x: 0, y: 0, width: 100, height: 32,
});

const start = code('start', 'Source');
const timer = code('timer', 'Target');

function scenario(
  effectiveLinks: EffectiveLink[] = [],
  buttons = [start, timer],
  buttonLinks: import('../../../../../types/settings/coreTypes').ButtonLink[] = [],
  authoredTeam?: string,
  workingCanvasBaseHeight?: number,
) {
  let now = 4;
  const saved = vi.fn();
  const { result, rerender } = renderHook(
    ({ scope }) => {
      const recording = useActiveRecordings([]);
      const labels = useLabelSelections();
      const recentActionsRef = useRef<string[]>([]);
      const getCurrentTime = () => now;
      const completeRecording = useRecordingCompletion({
        ...recording,
        ...labels,
        recentActionsRef,
        getCurrentTime,
        getCodingDuration: () => 30,
        addTimelineData: saved,
      });
      const layout = { id:'window', name:'Window', canvasWidth:400, canvasHeight:300, buttons, buttonLinks, workingCanvasBaseHeight };
      const authored = authoredTeam === undefined ? undefined : resolveRecordingLayout(layout);
      const panel = useCodePanelInteractions({
        linkLayout: authored && layout,
        recordingRoutes: authored?.recordingRoutes,
        unavailable: authored?.unavailable,
        pushClock: { current: now, revision: 1, layout, capture: false, usable: true },
        ...recording,
        ...labels,
        activeMode: 'code',
        activeActions: [],
        teamNames: [],
        teamContext: { team1Name: authoredTeam ?? '', team2Name: '' },
        selectedIds: [],
        customLayout: {
          id: 'window',
          name: 'Window',
          canvasWidth: 400,
          canvasHeight: 300,
          buttons, buttonLinks,
        },
        canvasScope: scope,
        effectiveLinks,
        getCurrentTime,
        completeRecording,
        recentActionsRef,
        setWarning: vi.fn(),
        setActiveLabelButtons: vi.fn(),
      });
      return { ...panel, active: recording.activeRecordings };
    },
    { initialProps: { scope: 'first' } },
  );
  return {
    active: () => result.current.active,
    labels: () => saved.mock.calls.map((call) => call[6]),
    intervals: () => saved.mock.calls.map((call) => call.slice(0, 3)),
    scope: (scope: string) => rerender({ scope }),
    press: (time: number, button: CodeWindowButton) => {
      now = time;
      act(() => result.current.handleCustomButtonClick(button));
    },
    toggle: (time: number, sourceId: string) => {
      now = time;
      act(() => result.current.handleActionToggle(sourceId));
    },
    edge: (
      time: number,
      source: 'code' | 'action-toggle',
      from: string,
      effect: 'activate' | 'deactivate',
      to = timer.id,
    ) => {
      now = time;
      act(() => result.current.handleRecordingLink(source, from, to, effect));
    },
  };
}

const controls: EffectiveLink[] = [
  { from: 'Control', fromId: 'control-1', to: 'Old name', toId: timer.id, type: 'activate' },
  { from: 'Control', fromId: 'control-2', to: 'Old name', toId: timer.id, type: 'deactivate' },
];

// Semantic fixtures for the separate connections in Hudl's timer example.
// They never imply an archive kind, script evaluation or toggle state machine.
describe('one resolved Code Window edge at a time', () => {
  it('starts a second code that survives the original code closing', () => {
    const run = scenario();
    run.press(4, start);
    run.edge(4, 'code', start.id, 'activate');
    run.press(5, start);
    expect(run.intervals()).toEqual([['Source', 4, 5]]);
    expect(run.active().Target.source?.buttonId).toBe(timer.id);
    run.press(7, timer);
    expect(run.intervals()).toEqual([['Source', 4, 5], ['Target', 4, 7]]);
  });

  it('an activation from Toggle #1 starts only the target, once', () => {
    const run = scenario(controls);
    run.press(1, timer);
    run.press(2, timer);
    run.toggle(4, 'control-1');
    run.toggle(5, 'control-1');
    run.press(7, timer);
    expect(run.intervals()).toEqual([['Target', 1, 2], ['Target', 4, 7]]);
  });

  it('a stop from Toggle #2 cannot close a same-name recording by another ID or scope', () => {
    const other = code('other', timer.name);
    const run = scenario(controls, [timer, other]);
    run.press(1, other);
    run.toggle(1.5, 'control-2');
    expect(run.intervals()).toEqual([]);
    run.press(2, other);
    run.press(4, timer);
    run.scope('second');
    run.toggle(6, 'control-2');
    expect(run.intervals()).toEqual([['Target', 1, 2]]);
    run.scope('first');
    run.toggle(7, 'control-2');
    run.toggle(8, 'control-2');
    expect(run.intervals()).toEqual([['Target', 1, 2], ['Target', 4, 7]]);
  });

  it('routes the two controls by ID after a rename without stealing an occupied row', () => {
    const other = code('other', timer.name);
    const run = scenario(controls, [other, timer]);
    run.press(1, other);
    run.toggle(1.5, 'control-1');
    expect(run.active().Target.source?.buttonId).toBe(other.id);
    run.press(2, other);
    run.toggle(4, 'control-1');
    expect(run.active().Target.source?.buttonId).toBe(timer.id);
    run.toggle(7, 'control-2');
    expect(run.intervals()).toEqual([['Target', 1, 2], ['Target', 4, 7]]);
  });

  it('does not turn an incoming edge, an unknown control or conflicting edges into a press', () => {
    const run = scenario([...controls, { ...controls[0], type: 'deactivate' }]);
    run.toggle(4, 'control-1');
    run.toggle(5, 'missing');
    run.toggle(6, timer.id);
    expect(run.active()).toEqual({});
    expect(run.intervals()).toEqual([]);
  });

  it('uses the exact linked label destination even with stale or repeated titles', () => {
    const label: CodeWindowButton = {
      ...code('label', 'Group'), type: 'label', labelValue: 'Selected',
    };
    const run = scenario([{
      type: 'activate', fromId: label.id, from: 'Old group',
      toId: timer.id, to: 'Old row',
    }], [label, code('other', timer.name), timer]);
    run.press(4, label);
    expect(run.active().Target.source?.buttonId).toBe(timer.id);
    run.press(7, timer);
    expect(run.intervals()).toEqual([['Target', 4, 7]]);
  });

  it('never starts or stops through an ambiguous ID', () => {
    const run = scenario(controls, [timer, code(timer.id, 'Other')]);
    run.toggle(3, 'control-1');
    expect(run.active()).toEqual({});
    run.press(4, timer);
    run.toggle(5, 'control-2');
    expect(run.intervals()).toEqual([]);
    run.press(7, timer);
    expect(run.intervals()).toEqual([['Target', 4, 7]]);
  });

  it('does not interpret an unknown stored effect as a stop', () => {
    const edge = { ...controls[0] };
    Reflect.set(edge, 'type', 'unrecognized');
    const run = scenario([edge]);
    run.press(4, timer);
    run.toggle(5, 'control-1');
    expect(run.intervals()).toEqual([]);
    run.press(7, timer);
    expect(run.intervals()).toEqual([['Target', 4, 7]]);
  });

  it('shares the exact click time at both exclusive boundaries', () => {
    const run = scenario([{
      type: 'exclusive', fromId: start.id, from: start.name,
      toId: timer.id, to: timer.name,
    }]);
    run.press(4, start);
    run.press(5.125, timer);
    run.press(6.625, start);
    run.press(7, start);
    expect(run.intervals()).toEqual([
      ['Source', 4, 5.125], ['Target', 5.125, 6.625], ['Source', 6.625, 7],
    ]);
  });

  it('never derives an archive link from same-name application settings', () => {
    const imported: CodeWindowButton = {
      ...start, nativeOrigin: { ref: 4, kind: 0, role: 'code' },
    };
    const run = scenario([
      { type: 'activate', from: imported.name, to: 'Unexpected' },
      { type: 'deactivate', from: imported.name, to: timer.name },
    ], [imported, timer]);
    run.press(1, timer);
    run.press(4, imported);
    run.press(5, imported);
    run.press(7, timer);
    expect(run.intervals()).toEqual([['Source', 4, 5], ['Target', 1, 7]]);
  });

  it('does not route an imported label through a local stop setting', () => {
    const label: CodeWindowButton = {
      ...code('label', 'Group'),
      type: 'label',
      labelValue: 'Selected',
      nativeOrigin: { ref: 3, kind: 1, role: 'label', secondaryName: 'Group' },
    };
    const run = scenario([
      { type: 'deactivate', from: label.name, to: timer.name },
    ], [label, timer]);
    run.press(4, timer);
    run.press(5, label);
    expect(run.intervals()).toEqual([]);
    run.press(7, timer);
    expect(run.intervals()).toEqual([['Target', 4, 7]]);
  });

  it('keeps button ownership and start time when a local label reactivates a code', () => {
    const label: CodeWindowButton = {
      ...code('label', 'Group'), type: 'label', labelValue: 'Selected',
    };
    const run = scenario([{
      type: 'activate', fromId: label.id, from: label.name,
      toId: timer.id, to: timer.name,
    }], [label, timer]);
    run.press(4, label);
    run.press(5, label);
    expect(run.active().Target.source?.buttonId).toBe(timer.id);
    run.press(7, timer);
    expect(run.intervals()).toEqual([['Target', 4, 7]]);
  });

  it('does not use a same-name fallback for a label stop edge', () => {
    const label: CodeWindowButton = {
      ...code('label', 'Group'), type: 'label', labelValue: 'Selected',
    };
    const other = code('other', timer.name);
    const run = scenario([{
      type: 'deactivate', fromId: label.id, from: label.name,
      toId: timer.id, to: timer.name,
    }], [label, timer, other]);
    run.press(4, other);
    run.press(5, label);
    expect(run.intervals()).toEqual([]);
    run.press(7, other);
    expect(run.intervals()).toEqual([['Target', 4, 7]]);
  });

  it('rejects an unclassified source, self-links and missing destinations', () => {
    const unknown: CodeWindowButton = {
      ...start,
      type: 'native',
      nativeOrigin: { ref: 8, kind: 999, role: 'unsupported' },
    };
    const run = scenario([], [unknown, timer]);
    run.edge(4, 'action-toggle', unknown.id, 'activate');
    run.edge(5, 'code', timer.id, 'activate');
    run.edge(6, 'action-toggle', 'control-1', 'activate', 'missing');
    expect(run.active()).toEqual({});
    expect(run.intervals()).toEqual([]);
  });
});

it('keeps independent ungrouped values across active rows without leaking them to later recordings', () => {
  const label = (id: string, ref: number, name: string, labelValue: string): CodeWindowButton => ({
    ...code(id, name), type: 'label', labelValue,
    nativeOrigin: { ref, kind: 1, role: 'label', secondaryName: name },
  });
  const raw = label('raw', 7, '', 'Won');
  const other = label('other', 8, '', 'Left');
  const grouped = label('grouped', 9, 'Result', 'Won');
  const run = scenario([], [timer, start, raw, other, grouped]);
  run.press(1, raw);
  run.press(2, timer);
  run.press(3, start);
  run.press(4, raw);
  run.press(4, raw);
  run.press(5, grouped);
  run.press(6, timer);
  run.press(7, other);
  run.press(8, start);
  run.press(9, timer);
  run.press(10, timer);
  const both = [{ group: 'Result', name: 'Won' }, { group: '', name: 'Won' }];
  expect(run.labels()).toEqual([both, [...both, { group: '', name: 'Left' }], undefined]);
  expect(run.intervals()).toEqual([['Target', 2, 6], ['Source', 3, 8], ['Target', 9, 10]]);
});

it('applies authored literals to the native row and group, keeping local placeholders guarded', () => {
  const action = {
    ...code('native', '${Team1} Lineout'),
    nativeOrigin: { ref: 4, kind: 0, role: 'code' as const },
  };
  const label: CodeWindowButton = {
    ...code('label', '${Team2} Source'), type: 'label', labelValue: 'Left',
    nativeOrigin: { ref: 5, kind: 1, role: 'label', secondaryName: 'Initial' },
  };
  const local = code('manual', '${Team1} Lineout');
  const run = scenario([], [action, label, local]);
  run.press(1, local);
  expect(run.active()).toEqual({});
  run.press(2, action);
  run.press(3, label);
  run.press(5, action);
  expect(run.intervals()).toEqual([['${Team1} Lineout', 2, 5]]);
  expect(run.labels()).toEqual([[{ group: '${Team2} Source', name: 'Left' }]]);
});

const begin = {id: 'edge', fromButtonId: 'start', toButtonId: 'timer', type: 'start'} as const;
it('starts both owners at one sample and keeps a receiver independently live across source repeats', () => {
  const target = {...timer, leadTimeSeconds: 2, lagTimeSeconds: 3};
  const run = scenario([], [start, target], [begin]);
  run.press(4, start);
  expect(run.active().Target.startTime).toBe(4);
  run.press(5, start);
  run.press(6, start);
  run.press(7, start);
  run.press(8, target);
  expect(run.intervals()).toEqual([['Source',4,5], ['Source',6,7], ['Target',2,11]]);
});
it('rejects an entire start if any receiver is missing, chained, or its row belongs to another ID', () => {
  const other = code('other', 'Target');
  for (const links of [[begin, {...begin,toButtonId:'absent'}],
      [begin, {...begin,fromButtonId:'timer',toButtonId:'start'}]]) {
    const run = scenario([], [start, timer], links);
    run.press(2, start);
    expect(run.active()).toEqual({});
  }
  const run = scenario([], [start, timer, other], [begin]);
  run.press(1, other);
  run.press(4, start);
  expect(Object.keys(run.active())).toEqual(['Target']);
  run.press(5, other);
  expect(run.intervals()).toEqual([['Target',1,5]]);
});
it('does not change legacy copy-on-stop or fire a start in reverse', () => {
  const run = scenario([{type:'activate', from:'Source', to:'Target',fromId:'start',toId:'timer'}],
    [start,timer],[{...begin,type:'activate'}]);
  run.press(3,start);
  expect(run.active().Target).toBeUndefined();
  run.press(7,start);
  expect(run.intervals()).toEqual(expect.arrayContaining([['Source',3,7],['Target',3,7]]));
  const reverse = scenario([], [start,timer],[begin]);
  reverse.press(2,timer);
  expect(reverse.active().Source).toBeUndefined();
});
it('settles a timed receiver at its deadline before a new linked start, never on an earlier repeat', () => {
  const run = scenario([], [start,{...timer,recordingMode:'single-click',lagTimeSeconds:2,extendOnRepeat:true}], [begin]);
  run.press(4,start);
  run.press(5,start);
  run.press(5.25,start);
  expect(run.active().Target.automatic?.deadline).toBe(6);
  run.press(5.5,start);
  run.press(6,start);
  expect(run.intervals()).toContainEqual(['Target',4,6]);
  expect(run.active().Target.startTime).toBe(6);
  expect(run.active().Target.automatic?.deadline).toBe(8);
});

it('switches only after the shared marker expires and keeps each initial label on its own interval', () => {
  const other = code('other','Other');
  const marker: CodeWindowButton = {...timer,recordingMode:'single-click',leadTimeSeconds:.5,lagTimeSeconds:.25};
  const tag = (id:string,labelValue:string):CodeWindowButton=>({...code(id,'Side'),type:'label',labelTargetMode:'linked',labelValue});
  const buttons = [start,other,marker,tag('u','First'),tag('v','Second')];
  const links = [begin,{...begin,id:'two',fromButtonId:'other'},
    {id:'exclude',type:'exclusive' as const,fromButtonId:'start',toButtonId:'other'},
    { ...begin,id:'u1',toButtonId:'u' },{...begin,id:'v1',fromButtonId:'other',toButtonId:'v'},
    ...['u','v'].map(id=>({...begin,id,type:'exclusive' as const,fromButtonId:id}))];
  const run=scenario([],buttons,links);
  run.press(2,start);
  run.press(2.1,other);
  expect(run.active().Source.startTime).toBe(2);
  expect(run.active().Other).toBeUndefined();
  expect(run.intervals()).toEqual([]);
  run.press(4,other);
  run.press(5,other);
  run.press(6,start);
  expect(run.intervals()).toEqual([['Source',2,4],['Target',1.5,2.25],['Other',4,5],['Target',3.5,4.25]]);
  expect(run.labels()).toEqual([undefined,[{group:'Side',name:'First'}],undefined,[{group:'Side',name:'Second'}]]);
});

describe('explicit Code to Label handoff', () => {
  const recipient: CodeWindowButton = { ...code('to', 'TO'), type: 'label', labelValue: 'Visitor' };
  const marker: CodeWindowButton = { ...code('from', 'Phase'), type: 'label', labelValue: 'Received' };
  const links = [
    { id:'switch', type:'exclusive' as const, fromButtonId:start.id,toButtonId:timer.id },
    { id:'before', type:'label-before' as const, fromButtonId:timer.id,toButtonId:recipient.id },
    { id:'after', type:'label-after' as const, fromButtonId:timer.id,toButtonId:marker.id },
  ];
  const effects: EffectiveLink[] = [{ from:start.name, to:timer.name, fromId:start.id,toId:timer.id,type:'exclusive' }];
  const buttons = [start,timer,recipient,marker];
  it('writes only on activation, isolates a concurrent Code and preserves the new interval', () => {
    const third = code('other','Other');
    const run = scenario([
      { from:start.name, to:timer.name, type:'exclusive' },
      { from:timer.name, to:third.name, type:'deactivate' },
      { from:timer.name, to:'Phantom', type:'activate' },
      ...effects,
    ],[...buttons,third],links);
    run.press(1,third);
    run.press(2,start);
    run.press(6,timer);
    run.press(7,timer);
    run.press(9,third);
    expect(run.intervals()).toEqual([['Source',2,6],['Target',6,7],['Other',1,9]]);
    expect(run.labels()).toEqual([[{group:'TO',name:'Visitor'}],[{group:'Phase',name:'Received'}],undefined]);
  });
  it('does not backfill an expired automatic instance, crossing a scope, or the first interval', () => {
    const timed = {...start, recordingMode:'single-click' as const, lagTimeSeconds:2};
    const run = scenario(effects,[timed,timer,recipient,marker],links);
    run.press(1,timed);
    run.press(3,timer);
    run.press(4,timer);
    run.press(5,timed);
    run.scope('elsewhere');
    run.press(6,timer);
    expect(run.active().Source.source?.scope).toBe('first');
    run.press(7,timer);
    expect(run.labels()).toEqual([undefined,...Array(2).fill([{group:'Phase',name:'Received'}])]);
  });
  it('rejects ambiguity before closing either owner or opening the next code', () => {
    const third = code('third','Other');
    const run = scenario([...effects,{from:timer.name,to:third.name,fromId:timer.id,toId:third.id,type:'deactivate'}],
      [...buttons,third],[...links,{id:'extra',fromButtonId:timer.id,toButtonId:third.id,type:'deactivate'}]);
    run.press(2,start);
    run.press(3,third);
    run.press(6,timer);
    expect(Object.keys(run.active()).sort()).toEqual(['Other','Source']);
    expect(run.intervals()).toEqual([]);
  });
});

it('checks resolved team names before immediate and delayed starts and before applying a label', () => {
  const source = {...code('owner','${Team1} Goal'),scriptIdentifier:'kick'};
  const scriptSource = 'IF (BUTTON #"kick" STATE=1, PUSH BUTTON DOWN)';
  for (const suffix of ['', ' WITH DELAY 2']) {
    const receiver = {...code('peer','Japan Goal'), scriptSource:scriptSource.replace('DOWN','DOWN'+suffix)};
    const run = scenario([], [source, receiver], [], 'Japan');
    run.press(2,source);
    expect(run.active()).toEqual({});
  }
  const label = {...code('label','${Team1} Side'),type:'label' as const,labelValue:'Left',scriptSource};
  const conflict = {...label,id:'duplicate',name:'Japan Side'};
  const denied = scenario([], [source,label,conflict], [], 'Japan');
  denied.press(2,source);
  expect(denied.active()).toEqual({});
  const run = scenario([], [source,label], [], 'Japan');
  run.press(2,source);
  run.press(5,source);
  expect(run.intervals()).toEqual([['Japan Goal',2,5]]);
  expect(run.labels()).toEqual([[{group:'Japan Side',name:'Left'}]]);
});

it('preflights a switch and only initializes the newly opened receiver', () => {
  const old = code('old', 'Rest');
  const marker: CodeWindowButton = {...code('tag','Phase'),type:'label',labelValue:'New'};
  const links = [
    begin,
    {...begin,id:'stop',type:'deactivate' as const,toButtonId:old.id},
    {id:'open',type:'label-after' as const,fromButtonId:timer.id,toButtonId:marker.id},
  ];
  const run = scenario([], [start,timer,old,marker],links);
  run.press(1,old);
  run.press(3,start);
  run.press(4,start);
  run.press(5,start);
  expect(run.active().Target.startTime).toBe(3);
  run.press(8,timer);
  expect(run.intervals()).toEqual([['Rest',1,3],['Source',3,4],['Target',3,8]]);
  expect(run.labels()).toEqual([undefined,undefined,[{group:'Phase',name:'New'}]]);
  for (const bad of [
    [start,timer,old],
    [start,timer,old,{...marker,name:'${Team1} Phase'}],
    [start,timer,{...old,name:timer.name},marker],
    [start,timer,old,{...marker,scriptSource:'PUSH BUTTON DOWN "X"'}],
  ]) {
    const blocked = scenario([],bad,links);
    blocked.press(1,bad[2]);
    blocked.press(3,start);
    expect(blocked.intervals()).toEqual([]);
    expect(Object.values(blocked.active()).map(row=>row.source?.buttonId)).toEqual(['old']);
  }
});

it('continues into one independent code only after an eligible result, protecting live or unavailable owners', () => {
  const result: CodeWindowButton = {
    ...code('result', 'Outcome'), type:'label', labelTargetMode:'linked', labelValue:'Won',
  };
  const apply = {id:'apply',fromButtonId:result.id,toButtonId:start.id,type:'deactivate' as const};
  const next = {...begin,fromButtonId:result.id};
  const rules: EffectiveLink[] = [
    {type:'deactivate',from:'Outcome',fromId:result.id,to:start.name,toId:start.id},
    // A matching global name must never expand the isolated handoff.
    {type:'activate',from:timer.name,to:'Global'},
  ];
  const run = scenario(rules,[start,timer,result],[apply,next]);
  run.press(1,result);
  expect(run.active()).toEqual({});
  run.press(2,start);
  run.press(3,result);
  expect(run.active().Target.startTime).toBe(3);
  run.press(4,start);
  run.press(5,result);
  expect(run.active().Target.startTime).toBe(3);
  run.press(6,timer);
  expect(run.intervals()).toEqual([['Source',2,3],['Source',4,5],['Target',3,6]]);
  expect(run.labels()).toEqual([[{group:'Outcome',name:'Won'}],[{group:'Outcome',name:'Won'}],undefined]);

  for (const name of ['  ', '${Team1} Result']) {
    const unbound = {...result,name};
    const rejected = scenario(rules,[start,timer,unbound],[apply,next]);
    rejected.press(2,start);
    rejected.press(3,unbound);
    expect(Object.keys(rejected.active())).toEqual(['Source']);
    expect(rejected.intervals()).toEqual([]);
    rejected.press(4,start);
    expect(rejected.labels()).toEqual([undefined]);
  }
  const occupied = code('other',timer.name);
  const blocked = scenario(rules,[start,timer,result,occupied],[apply,next]);
  blocked.press(1,occupied);
  blocked.press(2,start);
  blocked.press(3,result);
  expect(blocked.intervals()).toEqual([]);
  expect(blocked.active().Target.source?.buttonId).toBe(occupied.id);
  blocked.press(4,start);
  expect(blocked.labels()).toEqual([undefined]);
});

it('protects the archived row even between recordings after team expansion', () => {
  const source = {
    ...code('original', 'A'),
    nativeOrigin: { ref: 1, kind: 0, role: 'code' as const },
  };
  const receiver = code('timer', '${Team1}');
  for (const name of ['A', 'B']) {
    const run = scenario([], [source, start, receiver], [begin], name, 160);
    run.press(1, source);
    run.press(2, source);
    run.press(3, receiver);
    if (name === 'A') expect(run.active()).toEqual({});
    else expect(run.active().B.startTime).toBe(3);
    run.press(4, receiver);
    run.press(5, start);
    if (name === 'A') {
      expect(run.active()).toEqual({});
      expect(run.intervals()).toEqual([['A', 1, 2]]);
    } else {
      expect(run.active().Source.startTime).toBe(5);
      expect(run.active().B.startTime).toBe(5);
    }
  }
});
