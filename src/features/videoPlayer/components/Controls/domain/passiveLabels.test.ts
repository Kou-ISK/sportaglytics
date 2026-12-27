import { expect, it } from 'vitest';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import type { ActiveRecordingSession } from '../hooks/useActiveRecordings';
import { resolveRecordingLayout } from './nativeRecordingEdges';
import { applyPassiveLabels } from './passiveLabels';

const source =
  '$v="Pass"\nIF(BUTTON #"period" STATE = 1 AND BUTTON #"player" STATE = 1, ADD LABEL "Live":$v WITH ID "tag")';
const frame = { x: 0, y: 0, width: 50, height: 24 };
function layout(scriptSource = source): CodeWindowLayout {
  return {
    id: 'doc',
    name: 'Test',
    canvasWidth: 550,
    canvasHeight: 300,
    buttons: [
      {
        ...frame,
        id: 'switch',
        name: 'Period',
        type: 'toggle',
        scriptIdentifier: 'period',
      },
      {
        ...frame,
        id: 'code',
        name: 'Player',
        type: 'action',
        scriptIdentifier: 'player',
      },
      { ...frame, id: 'other', name: 'Other', type: 'action' },
      {
        ...frame,
        id: 'passive',
        name: 'Observer',
        type: 'inactive',
        scriptSource,
      },
    ],
  };
}
function session(buttonId: string, scope = 'current'): ActiveRecordingSession {
  return {
    source: { scope, buttonId },
    teamName: '',
    startTime: 1,
    leadTimeSeconds: 0,
    lagTimeSeconds: 0,
    activateTargets: [],
    activateTargetColors: {},
  };
}
it('labels once per eligible interval, regardless of switch/code order; excludes foreign clocks and blocked labels', () => {
  const { passive, unavailable } = resolveRecordingLayout(layout());
  expect(passive?.programs.has('passive')).toBe(true);
  expect(unavailable.has('passive')).toBe(true);
  const sessions = {
    a: session('code'),
    b: session('other'),
    other: session('other', 'another'),
    closed: {
      ...session('other'),
      automatic: { duration: 1, deadline: 2, extendOnRepeat: false },
    },
    blocked: { ...session('other'), labelGate: 'blocked' as const },
  };
  const apply = (
    open: Record<string, ActiveRecordingSession>,
    held = ['switch'],
  ) => applyPassiveLabels(passive, open, 'current', 2, held, unavailable);
  expect(apply(sessions, [])).toBe(sessions);
  const first = apply(sessions);
  const second = apply({ ...first, c: session('other') });
  for (const key of ['a', 'b', 'c'])
    expect(second[key].trackedLabels).toEqual([
      { group: 'Live', name: 'Pass', trackingId: 'tag' },
    ]);
  for (const key of ['other', 'closed', 'blocked'])
    expect(second[key].trackedLabels).toBeUndefined();
  expect(
    apply({ ...sessions, a: sessions.closed }).b.trackedLabels,
  ).toBeUndefined();
  expect(sessions.a.trackedLabels).toBeUndefined();
});
it('rejects incomplete references, disabled scripts, ambiguous IDs and duplicate tracking writers', () => {
  for (const script of [
    source.replace('period', 'missing'),
    source.replace('= 1', '= 0'),
    source + '\nPUSH BUTTON DOWN #"player"',
  ]) {
    expect(resolveRecordingLayout(layout(script)).passive).toBeUndefined();
  }
  for (const i of [0, 1, 3]) {
    const doc = layout();
    doc.buttons.push({ ...doc.buttons[i], id: 'copy' });
    expect(resolveRecordingLayout(doc).passive).toBeUndefined();
  }
});

it('binds the eight independently tracked Time slots by ID in a saved inactive program', () => {
  const doc = layout();
  const slots = Array.from({ length: 8 }, (_, n) => 'Q' + (n + 1));
  const observer = doc.buttons[3];
  observer.scriptIdentifier = 'AT1';
  observer.scriptSource = [
    ...slots.map((id) => '$' + id + ' = "Period ' + id + '"'),
    ...slots.map(
      (id) =>
        "if (button #'" +
        id +
        '\' state = 1, ADD LABEL "Time":$' +
        id +
        ' WITH ID "slot' +
        id +
        '")',
    ),
  ].join('\n');
  doc.buttons.push(
    ...slots.map((id) => ({
      ...frame,
      id,
      type: 'toggle' as const,
      name: 'Period ' + id,
      scriptIdentifier: id,
    })),
  );
  const restored = resolveRecordingLayout(JSON.parse(JSON.stringify(doc)));
  const result = applyPassiveLabels(
    restored.passive,
    { target: session('code') },
    'current',
    4,
    ['Q2', 'Q7'],
    restored.unavailable,
  );
  expect(result.target.trackedLabels?.map((t) => t.name)).toEqual([
    'Period Q2',
    'Period Q7',
  ]);
});

it('keeps active writer priority on a shared tracker', () => {
  const doc = layout();
  doc.buttons.push({
    ...frame,
    id: 'live',
    type: 'action',
    name: 'Live',
    scriptIdentifier: 'own',
    scriptSource:
      '$v="Defined"\nIF (BUTTON #"own" STATE = 1, ADD LABEL "Result":$v WITH ID "tag")',
  });
  const view = resolveRecordingLayout(doc);
  expect(view.statuses.get('live')).toMatchObject({
    status: 'resolved',
    effects: { activationRules: [{ label: { trackingId: 'tag' } }] },
  });
  expect(view.passive).toBeUndefined();
  doc.buttons[4].scriptSource = doc.buttons[4].scriptSource?.replace(
    '"tag"',
    '"unique"',
  );
  expect(resolveRecordingLayout(doc).passive).toBeDefined();
});

it('normalizes one explicit NOT comparison to a positive state, never an unknown or an up edge', () => {
  const condition = 'BUTTON #"player" STATE = 1';
  const read = (test: string) =>
    resolveRecordingLayout(layout(source.replace(condition, test)));
  const view = read('NOT (BUTTON #"player" STATE = 0)');
  const rows = { a: session('code') };
  const next = applyPassiveLabels(
    view.passive,
    rows,
    'current',
    2,
    ['switch'],
    view.unavailable,
  );
  expect(next.a.trackedLabels?.map((t) => t.name)).toEqual(['Pass']);
  for (const invalid of [
    'NOT (BUTTON #"player" STATE = 1)',
    'NOT (BUTTON #"unknown" STATE = 0)',
    'NOT (BUTTON #"player" STATE = 0 OR BUTTON #"period" STATE = 0)',
  ])
    expect(read(invalid).passive).toBeUndefined();
});

it('keeps both palette colors and the observer bound to the same authored toggle', () => {
  const model = layout();
  model.buttons.push(
    {
      ...frame,
      id: 's1',
      name: 'On',
      type: 'inactive',
      color: '#ab1122',
      scriptIdentifier: 'lit',
    },
    {
      ...frame,
      id: 's2',
      name: 'Off',
      type: 'inactive',
      color: '#123456',
      scriptIdentifier: 'dim',
    },
  );
  const toggle = model.buttons[0];
  toggle.scriptSource =
    'BUTTON COLOR #"dim"\n$own=($THIS_BUTTON)\nIF(BUTTON $own STATE=1,BUTTON COLOR #"lit")';
  for (const active of [[], ['switch'], []]) {
    const view = resolveRecordingLayout(model, active);
    expect(view.statuses.get('switch')).toMatchObject({
      status: 'resolved',
      effects: { color: active.length ? '#ab1122' : '#123456' },
    });
    const current = { one: session('code') };
    const result = applyPassiveLabels(
      view.passive,
      current,
      'current',
      2,
      active,
      view.unavailable,
    );
    expect(result.one.trackedLabels?.length ?? 0).toBe(active.length);
  }
  model.buttons.at(-1)!.hotkey = 'x';
  const blocked = resolveRecordingLayout(model, ['switch']);
  expect(blocked.unavailable.has('switch')).toBe(true);
  expect(blocked.passive).toBeUndefined();
});

it('selects the value from a verified switch only on a positive code guard and tracks once across switches', () => {
  const program =
    'IF(BUTTON #"period" STATE=1,$v="Second",$v="First")\nIF(BUTTON #"player" STATE=1,ADD LABEL "Part":$v WITH ID "tag")';
  const view = resolveRecordingLayout(
    JSON.parse(JSON.stringify(layout(program))),
  );
  const rows = {
    a: session('code'),
    b: session('other'),
    c: session('code', 'other'),
  };
  const apply = (
    state: Parameters<typeof applyPassiveLabels>[1],
    held: string[],
  ) =>
    applyPassiveLabels(
      view.passive,
      state,
      'current',
      2,
      held,
      view.unavailable,
    );
  const on = apply(rows, ['switch']);
  const off = apply(rows, []);
  expect(on.a.trackedLabels?.map((t) => t.name)).toEqual(['Second']);
  expect(apply(off, ['switch']).a.trackedLabels?.map((t) => t.name)).toEqual([
    'First',
  ]);
  expect(on.c.trackedLabels).toBeUndefined();
  expect(apply({ b: rows.b }, ['switch']).b.trackedLabels).toBeUndefined();
  for (const bad of [
    program.replace('period', 'player'),
    program.replace('player', 'period'),
    program.replace('period', 'other'),
    program.replace('=1,ADD', '=0,ADD'),
    program + '\n' + program.split('\n')[1],
  ])
    expect(resolveRecordingLayout(layout(bad)).passive).toBeUndefined();
});
