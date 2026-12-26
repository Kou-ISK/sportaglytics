import { expect, it } from 'vitest';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import { resolveRecordingLayout } from './nativeRecordingEdges';
import { measureLabels } from './measureLabels';
import { collectInstanceCounts, liveButtonCounts, matchesCount } from './instanceCounts';

const code = (
  ref: number,
  scriptSource = 'SHOW COUNT INSTANCES',
): CodeWindowButton => ({
  id: String(ref),
  name: 'A',
  type: 'native',
  scriptSource,
  x: 0,
  y: 0,
  width: 120,
  height: 36,
  nativeOrigin: { ref, kind: 0, role: 'code' },
});
const context = { team1Name: 'Red', team2Name: 'Blue' };
const fixture: CodeWindowLayout = {
  id: 'counts',
  name: 'Test',
  canvasWidth: 300,
  canvasHeight: 200,
  buttons: [
    {
      ...code(1, 'SHOW COUNT INSTANCES WHERE ROW = ($THIS_BUTTON)'),
      name: '${Team1}',
    },
    code(2, '$n = COUNT INSTANCES WHERE ROW = "A"\nSHOW $n'),
    code(3),
    code(4),
    code(5),
    code(6, 'SHOW COUNT INSTANCES\nRENAME "Other"'),
    {
      ...code(7),
      nativeOrigin: { ref: 7, kind: 1, role: 'label', secondaryName: 'Group' },
    },
    {
      ...code(8),
      nativeOrigin: {
        ref: 8,
        kind: 0,
        role: 'code',
        sourceTiming: { lagEnabled: true },
      },
    },
    {
      ...code(9),
      nativeOrigin: undefined,
      type: 'action',
      showScriptOutput: true,
    },
  ],
  nativeDraft: {
    format: 'sportscode-edit-only-v1',
    offsetX: 0,
    offsetY: 0,
    fallbackRefs: [],
    omittedWindowFields: [],
    omittedButtonFields: [],
    omittedScriptFields: [],
    omittedLinkFields: [],
    links: [{ ref: 22, from: 4, to: 5, kind: 1, unresolved: false }],
  },
};

it('projects the saved name literally, never counts a pending interval and rebinds after timeline switches', () => {
  const before = structuredClone(fixture);
  const projection = resolveRecordingLayout(fixture, ['1']);
  expect([...projection.unavailable]).toEqual(['4', '5', '6', '7', '8']);
  const rows = ['A', 'A', 'a', 'Red', '${Team1}'].map((actionName) => ({
    actionName,
  }));
  const count = (input: typeof rows) =>
    collectInstanceCounts(projection, input, context).map(
      ({ buttonId, count }) => [buttonId, count],
    );
  expect(count(rows)).toEqual([
    ['1', 1],
    ['2', 2],
    ['3', 5],
    ['9', 5],
  ]);
  expect(count([])).toEqual([
    ['1', 0],
    ['2', 0],
    ['3', 0],
    ['9', 0],
  ]);
  expect(fixture).toEqual(before);
});

const scene = (startTime: number, ...pairs: [string, string][]) => ({
  actionName: 'A',
  startTime,
  labels: pairs.map(([group, name]) => ({ group, name })),
});
const snapshot = (source: string, rows: ReturnType<typeof scene>[]) => {
  const layout = { ...fixture, buttons: [code(1, 'SHOW COUNT ' + source)] };
  const [result] = collectInstanceCounts(
    resolveRecordingLayout(layout, []),
    rows,
    context,
  );
  return {
    result,
    clips: measureLabels(rows, result.tally!, true).evidence.map(
      (x) => x.startTime,
    ),
  };
};
it('measures occurrences after selection and keeps one evidence item per matching scene', () => {
  const rows = [
    scene(9, ['Result', 'Made']),
    scene(2),
    scene(5, ['Review', 'Made'], ['Result', 'Miss'], ['Also', 'Made']),
  ];
  const before = structuredClone(rows);
  const { result, clips } = snapshot(
    'LABEL "Made" IN INSTANCES LIMIT 1, 1',
    rows,
  );
  expect(clips).toEqual([5]);
  expect(result).toMatchObject({ occurrences: 2, count: 1 });
  expect(liveButtonCounts([result])).toEqual([{ buttonId: '1', count: 2 }]);
  expect(snapshot('"Result"."Made"', rows).clips).toEqual([9]);
  expect(snapshot('"Result".""', rows).clips).toEqual([9, 5]);
  expect(snapshot('LABELS IN INSTANCES LIMIT 1', rows).result.occurrences).toBe(
    0,
  );
  expect(rows).toEqual(before);
  const ambiguous = snapshot('LABELS IN INSTANCES LIMIT 1', [
    scene(1),
    scene(1, ['a', 'b']),
  ]);
  expect(ambiguous.result.issue).toBeTruthy();
  expect(liveButtonCounts([ambiguous.result])).toEqual([]);
  expect(ambiguous.clips).toEqual([]);
});
it('compares numeric group values only when unambiguous and never treats invalid data as zero', () => {
  const range =
    'instances where (label_in_group "group_name" > 5 AND label_in_group "group_name" <= 10)';
  const rows = ['5', '5.1', '10', '11'].map((n, i) =>
    scene(i, ['group_name', n], ['x', 'unrelated']),
  );
  expect(snapshot(range, [...rows, scene(8)]).clips).toEqual([1, 2]);
  for (const row of [
    scene(4, ['group_name', '6'], ['group_name', '7']),
    scene(4, ['group_name', '10m']),
    scene(4, ['group_name', '10.0000000000000001']),
  ]) {
    const { result, clips } = snapshot(range, [...rows, row]);
    expect(result.issue).toBeTruthy();
    expect(liveButtonCounts([result])).toEqual([]);
    expect(clips).toEqual([]);
  }
});
it('keeps raw links, unknown scripts and unsupported timing out of live label counts', () => {
  const layout = {
    ...fixture,
    buttons: fixture.buttons.map((b) => ({
      ...b,
      scriptSource:
        b.id === '6' ? 'SHOW COUNT LABELS\nSEND "x"' : 'SHOW COUNT LABELS',
    })),
  };
  expect(
    collectInstanceCounts(resolveRecordingLayout(layout, []), [], context).map(
      (x) => x.buttonId,
    ),
  ).toEqual(['1', '2', '3', '9']);
});

it.each(['omittedScriptFields', 'omittedLinkFields'] as const)(
  'does not enable new native programs with missing %s',
  (field) => {
    const layout = structuredClone(fixture);
    layout.nativeDraft![field] = ['unknown'];
    layout.buttons = [code(1, 'SHOW COUNT LABELS'), code(2)];
    const model = resolveRecordingLayout(layout);
    expect(model.unavailable.has('1')).toBe(true);
    expect(
      collectInstanceCounts(model, [], context).map((r) => r.buttonId),
    ).toEqual(['2']);
  },
);

it('resolves numeric row predicates as presentation only, separately from quoted titles', () => {
  const titles = [
    '= 2',
    '!= 2',
    '< 2',
    '<= 2',
    '> 2',
    '>= 2',
    '<= 3',
    '= 0',
    '= 1.5',
    '= 9007199254740992',
    '= 2 AND ROW = 1',
  ];
  const programs = [
    ...titles.map((token) => 'show count instances where row ' + token),
    'show ROW_NAME (3)',
    'show ROW_NAME (3)\nPUSH BUTTON DOWN "X"',
    '$t = instances where row = 2\nSHOW COUNT $t\nSHOW $t',
    'show count instances where row = "2"\nshow instances where row = "2"',
  ];
  const buttons = programs.map(
    (scriptSource, i): CodeWindowButton => ({
      id: String(i),
      name: 'Result ' + i,
      x: 0,
      y: 0,
      width: 90,
      height: 50,
      type: i >= 13 ? 'movie' : 'inactive',
      scriptSource,
    }),
  );
  const model = resolveRecordingLayout({
    id: 'ordered',
    name: 'Order',
    buttons,
    canvasWidth: 350,
    canvasHeight: 350,
  });
  const items = ['2', 'B', 'B', 'Other'].map((actionName) => ({
    actionName,
    startTime: 0,
    endTime: 1,
    labels: [],
  }));
  const rows = ['Empty', 'B', '2'].map((name) => ({ name }));
  expect([...model.rowNames!]).toEqual([['11', 3]]);
  const results = collectInstanceCounts(model, items, context, true, rows);
  expect(results.map((r) => [r.buttonId, r.count])).toEqual([
    ['0', 2],
    ['1', 1],
    ['2', 0],
    ['3', 2],
    ['4', 1],
    ['5', 3],
    ['6', 3],
    ['13', 2],
    ['14', 1],
  ]);
  expect(liveButtonCounts(results)).toEqual([]);
  expect(
    collectInstanceCounts(model, items, context, true).map((r) => r.buttonId),
  ).toEqual(['14']);
});

it('excludes every negative label from the counted scenes and their movie evidence', () => {
  const filter = { labels: { left: 'Accepted', operator: 'and not' as const,
    right: 'Void', more: ['Review'] } };
  const scenes = [[], ['Accepted'], ['Accepted','Void'], ['Review','Accepted'], ['Other']];
  expect(scenes.map(values => matchesCount({
    actionName:'A', labels:values.map(name => ({name,group:'Result'})),
  }, filter))).toEqual([false,true,false,false,false]);
});

it('keeps native self rows literal and marks unbound local team rows unavailable in Reports', () => {
  const name = '${Team1} Scrum';
  const scripted = resolveRecordingLayout({ ...fixture, buttons: [
    { ...fixture.buttons[0], name },
    { ...fixture.buttons[0], name, id:'local', type:'action', nativeOrigin:undefined },
  ]});
  const [literal, local] = collectInstanceCounts(scripted,
    [{ actionName:name }],
    { team1Name:'', team2Name:'' }, true);
  expect(literal.count).toBe(1);
  expect(local.issue).toContain('チーム名');
  expect(collectInstanceCounts(scripted, [], context, true)[1].issue).toBeUndefined();
});

it('filters by instance length for both a held count and the scenes in the corresponding Movie',()=>{
  const expression='"Hit" WHERE ROW = "Event" AND TIME > 14 AND TIME < 24';
  const read=resolveRecordingLayout({...fixture,buttons:[
    code(1,'$n = COUNT '+expression+'\nSHOW $n'),
    {...code(2,'$hits = '+expression+'\nSHOW COUNT $hits\nSHOW $hits'),type:'movie',nativeOrigin:undefined},
  ]});
  const scenes=[14,15,24,25,-1].map(length=>({actionName:'Event',labels:[{name:'Hit'}],startTime:100,endTime:100+length}));
  const results=collectInstanceCounts(read,scenes,context,true);
  expect(results.map(r=>r.count)).toEqual([1,1]);
  for(const result of results) {
    expect(scenes.filter(s=>matchesCount(s,result))).toEqual([scenes[1]]);
    expect(matchesCount({actionName:'Event',labels:[{name:'Hit'}]},result)).toBe(false);
  }
});

it.each([['>=',1],['=',1],['<',0],['>',0],['<=',1]] as const)(
  'compares decimal clip durations at TIME %s without subtractive rounding',
  (operator,expected)=>{
    const read=resolveRecordingLayout({...fixture,buttons:[
      code(1,'$n = COUNT "Hit" WHERE ROW = "Event" AND TIME '+operator+' 0.3\nSHOW $n'),
    ]});
    const scene={actionName:'Event',labels:[{name:'Hit'}],startTime:1.1,endTime:1.4};
    const [result]=collectInstanceCounts(read,[scene],context,true);
    expect(result.issue).toBeUndefined();
    expect(result.count).toBe(expected);
    expect(matchesCount(scene,result)).toBe(Boolean(expected));
  },
);
