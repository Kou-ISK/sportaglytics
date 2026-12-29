import { expect, it } from 'vitest';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import { resolveRecordingLayout } from './nativeRecordingEdges';
import { collectInstanceCounts, matchesCount } from './instanceCounts';
import { describeScriptBlock } from './scriptedLayout';

const context = { team1Name: '', team2Name: '' };
const control = (
  ref: number,
  name: string,
  scriptIdentifier: string,
  kind: number,
  scriptSource?: string,
): CodeWindowButton => ({
  id: 'id' + ref,
  type: 'native',
  x: 0,
  y: 0,
  width: 120,
  height: 40,
  name,
  scriptIdentifier,
  scriptSource,
  nativeOrigin: {
    ref,
    kind,
    role: kind === 0 ? 'code' : kind === 1 ? 'label' : 'unsupported',
    secondaryName: '',
  },
});
const all = [
  {
    id: '1',
    actionName: 'First',
    startTime: 0,
    endTime: 2,
    labels: [{ name: 'Pass' }],
  },
  {
    id: '2',
    actionName: 'First',
    startTime: 3,
    endTime: 4,
    labels: [
      { group: 'One', name: 'Pass' },
      { group: 'Two', name: 'Pass' },
      { name: 'Lost' },
    ],
  },
  {
    id: '3',
    actionName: 'Second',
    startTime: 4,
    endTime: 6,
    labels: [{ name: 'Pass' }],
  },
  {
    id: '4',
    actionName: 'First',
    startTime: 5,
    endTime: 6,
    labels: [{ name: 'Pass' }, { name: 'Pass' }],
  },
  {
    id: '5',
    actionName: 'First',
    startTime: 6,
    endTime: 8,
    labels: [{ name: 'Lost' }],
  },
  { id: '6', actionName: 'First', startTime: 7, endTime: 8 },
];
const paired =
  '$a = #"row_1"\n$chance = #"tag" where row = $a and start time >= 3 and start time <= 5\nSHOW COUNT $chance\nSHOW $chance';
function layout(): CodeWindowLayout {
  return {
    id: 'demo',
    name: 'Example',
    canvasHeight: 200,
    canvasWidth: 500,
    buttons: [
      control(1, 'First', 'row_1', 0),
      control(2, 'Pass', 'tag', 1),
      control(3, 'Review', 'report', 777, paired),
      control(
        4,
        'Live count',
        'live',
        0,
        'SHOW COUNT #"tag" AND NOT "Lost" WHERE ROW = #"row_1" AND END TIME > 2',
      ),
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
      links: [],
    },
  };
}
it('extracts only Report data from a matched pair and never enables the unclassified button', () => {
  const raw = layout();
  const before = structuredClone(raw);
  const projection = resolveRecordingLayout(raw);
  expect(projection.unavailable.has('id3')).toBe(true);
  expect(projection.layout?.buttons[2].type).toBe('native');
  expect(describeScriptBlock(projection, 'id3')).toContain('Report');
  expect(
    collectInstanceCounts(projection, all, context).map((c) => c.name),
  ).toEqual(['Live count']);
  const counts = collectInstanceCounts(projection, all, context, true);
  expect(
    counts.map((result) => [
      result.count,
      all.filter((scene) => matchesCount(scene, result)).map((s) => s.id),
    ]),
  ).toEqual([
    [2, ['2', '4']],
    [1, ['4']],
  ]);
  expect(raw).toEqual(before);
  const reopened = resolveRecordingLayout(JSON.parse(JSON.stringify(raw)));
  expect(collectInstanceCounts(reopened, all, context, true)).toEqual(counts);
  raw.buttons[0].name = 'Second';
  expect(
    collectInstanceCounts(resolveRecordingLayout(raw), all, context, true).map(
      (r) => r.count,
    ),
  ).toEqual([1, 1]);
});

it('rejects ambiguous IDs, dynamic or linked references and never falls back to a broader selection', () => {
  for (const mutate of [
    (raw: CodeWindowLayout) => raw.buttons.push(control(9, 'Other', 'tag', 1)),
    (raw: CodeWindowLayout) => (raw.buttons[0].scriptSource = 'RENAME "First"'),
    (raw: CodeWindowLayout) => (raw.buttons[1].scriptIdentifier = 'renamed'),
    (raw: CodeWindowLayout) =>
      raw.nativeDraft?.links.push({
        ref: 7,
        from: 1,
        to: 2,
        kind: 1,
        unresolved: false,
      }),
    (raw: CodeWindowLayout) =>
      raw.nativeDraft?.links.push({
        ref: 7,
        from: 3,
        to: 4,
        kind: 0,
        unresolved: false,
      }),
    (raw: CodeWindowLayout) => (raw.buttons[0].name = ''),
  ]) {
    const raw = layout();
    mutate(raw);
    const projection = resolveRecordingLayout(raw);
    expect(collectInstanceCounts(projection, all, context, true)).toEqual([]);
    expect(projection.unavailable.has('id4')).toBe(true);
  }
});

it.each([
  ['"Pass"', ['1', '2', '3', '4']],
  ['not "Pass"', ['5','6']],
  ['not "Lost" where row = "First"', ['1','4','6']],
  ['"Pass" OR "Missing" OR "Lost" where row = "First"', ['1','2','4','5']],
  ['"Pass" AND "Lost" AND "Missing"', []],
  ['"Pass" OR "Lost" where row = "First"', ['1', '2', '4', '5']],
  ['"Pass" AND "Lost"', ['2']],
  ['"Pass" AND NOT "Lost" where row = "First"', ['1', '4']],
  ['"Pass" where row != "First"', ['3']],
  ['instances where start time >= 3 and end time <= 6', ['2', '3', '4']],
  ['instances where end time = 6', ['3', '4']],
  ['"Missing" where row = "First"', []],
] as const)(
  'counts exact matching instances for %s',
  (expression, expected) => {
    const raw = layout();
    raw.buttons[3].scriptSource = 'SHOW COUNT ' + expression;
    const [result] = collectInstanceCounts(
      resolveRecordingLayout(raw),
      all,
      context,
    );
    expect(result.count).toBe(expected.length);
    expect(
      all.filter((item) => matchesCount(item, result)).map((item) => item.id),
    ).toEqual(expected);
  },
);

it('uses the same clock and exact scene IDs for live count and Report evidence', () => {
  const raw = layout();
  const time = '00:01:02.45';
  raw.buttons[3].scriptSource =
    'SHOW COUNT INSTANCES WHERE START TIME > ' + time;
  raw.buttons[2].scriptSource = paired
    .replace('>= 3', '> ' + time)
    .replace('<= 5', '<= 00:01:03');
  const events = [62.449, 62.45, 62.451, 63, 63.01].map((startTime, i) => ({
    ...all[0],
    id: String(i),
    startTime,
    endTime: startTime + 1,
  }));
  const projection = resolveRecordingLayout(raw);
  const ids = (report: boolean) =>
    collectInstanceCounts(projection, events, context, report).map((count) =>
      events.filter((e) => matchesCount(e, count)).map((e) => e.id),
    );
  expect(ids(false)).toEqual([['2', '3', '4']]);
  expect(ids(true)).toContainEqual(['2', '3']);
  expect(projection.unavailable.has('id3')).toBe(true);
  raw.buttons[3].scriptSource =
    'SHOW COUNT INSTANCES WHERE START TIME > 00:72:00';
  expect(resolveRecordingLayout(raw).unavailable.has('id4')).toBe(true);
});

it('matches a label and group on different tags of the same scene once, even after switching documents', () => {
  const raw = layout();
  raw.buttons = [
    control(1, 'Grouped', 'a', 0, 'SHOW COUNT INSTANCES WHERE GROUP = "One"'),
    control(2, 'Included', 'b', 0, 'SHOW COUNT "Lost" WHERE GROUP = "One"'),
    control(3, 'Excluded', 'c', 0, 'SHOW COUNT "Lost" WHERE GROUP != "One"'),
    control(
      4,
      'Other row',
      'd',
      0,
      'SHOW COUNT INSTANCES WHERE GROUP = "One" AND ROW = "Second"',
    ),
    control(
      5,
      'Unknown kind',
      'e',
      777,
      'SHOW COUNT INSTANCES WHERE GROUP = "One"',
    ),
  ];
  const runtime = resolveRecordingLayout(raw);
  const count = (items: typeof all) =>
    collectInstanceCounts(runtime, items, context, true).map((result) => [
      result.count,
      items
        .filter((scene) => matchesCount(scene, result))
        .map((scene) => scene.id),
    ]);
  expect(count(all)).toEqual([
    [1, ['2']],
    [1, ['2']],
    [1, ['5']],
    [0, []],
  ]);
  const changed = structuredClone(all);
  changed[1].labels = [{ name: 'Lost' }];
  changed[2].labels = [
    { name: 'Pass', group: 'One' },
    { name: 'Other', group: 'One' },
  ];
  expect(count(changed)).toEqual([
    [1, ['3']],
    [0, []],
    [2, ['2', '5']],
    [1, ['3']],
  ]);
  expect(runtime.unavailable.has('id5')).toBe(true);
  raw.nativeDraft?.links.push({
    ref: 9,
    from: 1,
    to: 2,
    kind: 1,
    unresolved: false,
  });
  expect(
    collectInstanceCounts(resolveRecordingLayout(raw), all, context, true).map(
      (r) => r.name,
    ),
  ).toEqual(['Excluded', 'Other row']);
});

it('recomputes both OUTPUT COLOR counts on edits without dropping the common exclusions', () => {
  const raw = layout();
  const filter = ' AND NOT "Void" AND NOT "Offside" WHERE GROUP="Play" AND ROW != "First"';
  raw.buttons[3].scriptSource = [
    '$miss = COUNT "Miss"' + filter,
    '$made = COUNT "Made"' + filter,
    'SHOW $made',
    'IF ($made > $miss, OUTPUT COLOR (0,100,0), OUTPUT COLOR (100,0,0))',
  ].join('\n');
  const projection = resolveRecordingLayout(raw);
  const rows = ['Miss', 'Miss', 'Miss', 'Made', 'Made', 'Miss'].map((name, i) => ({
    actionName: i === 0 ? 'First' : 'Other',
    labels: [{ name }, { name: i === 1 ? 'Offside' : 'Ok', group: i === 2 ? 'Other' : 'Play' }],
  }));
  const read = () => collectInstanceCounts(projection, rows, context)[0];
  expect(read()).toMatchObject({ count: 2, comparison: { name: 'Miss', count: 1 }, outputColor: '#00ff00' });
  rows[3].labels.push({ name: 'Void' });
  expect(read()).toMatchObject({ count: 1, comparison: { count: 1 }, outputColor: '#ff0000' });
});
