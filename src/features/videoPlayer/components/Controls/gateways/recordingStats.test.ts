import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import {
  collectInstanceCounts,
  liveButtonCounts,
} from '../domain/instanceCounts';
import {
  liveDurationOutputs,
  collectReportMetrics,
} from '../domain/reportMetrics';
import { labelPercent } from '../domain/measureLabels';
import { writerSignals } from '../domain/linkedLabelWindow';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';

const open = (prefix = '') =>
  makeNativeDraft(
    Buffer.from(
      readFileSync('electron/src/sportscodeWindow/' + prefix + 'Stats.synthetic.b64', 'utf8'),
      'base64',
    ),
    'Neutral',
  ).layout;
const button = (doc: CodeWindowLayout, key: string) =>
  doc.buttons.find((b) => b.scriptIdentifier === key)!;
const restore = (doc: CodeWindowLayout) => {
  const file: unknown = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(doc)),
  );
  if (!isCodeWindowFilePayload(file)) throw Error('invalid saved stats');
  return file.layout;
};
const context = { team1Name: 'A', team2Name: 'B' };
const scene = (
  actionName: string,
  endTime: number,
  ...labels: [string, string][]
) => ({
  id: actionName + endTime,
  actionName,
  startTime: 0,
  endTime,
  memo: 'unchanged',
  labels: labels.map(([group, name]) => ({ group, name })),
});
const timeline = [
  scene('Entry', 1),
  scene('Entry', 2),
  scene('Pursuit', 3601.123),
  scene('Pursuit', 2),
  scene(
    'Drive',
    4,
    ['State', 'Checked'],
    ['State', 'Checked'],
    ['Other', 'Checked'],
  ),
  scene('Different', 3, ['State', 'Not checked'], ['Other', 'Checked']),
  scene('Open phase', 1, ['Phase', 'First'], ['Phase', 'Second']),
  scene('Mark point', 3),
];
it.each(['', 'versioned-'])('%sopens archived Codes with stable keys, separates matching occurrences and evidence, and resolves paired duration percentages', (prefix) => {
  const source = open(prefix);
  const before = structuredClone(source);
  for (const doc of [source, restore(source)]) {
    const runtime = resolveRecordingLayout(doc, [button(doc, 'elapsed').id]);
    expect([...runtime.unavailable]).toEqual([]);
    expect(button(runtime.layout!, 'tagCount')).toMatchObject({
      type: 'action',
      name: 'Drive',
    });
    expect(
      button(runtime.layout!, 'elapsed').nativeOrigin?.shortcut?.keys,
    ).toBe('t');
    const totals = collectInstanceCounts(runtime, timeline, context);
    expect(totals.map((t) => [t.name, t.count, t.occurrences])).toEqual([
      ['Entry', 2, undefined],
      ['Drive', 1, 3],
      ['Occurrences', 1, 2],
      ['All phase labels', 1, 2],
      ['Phase scenes', 1, undefined],
      ['Flag', 0, 0],
    ]);
    expect(liveButtonCounts(totals).map((t) => t.count)).toEqual([
      2, 3, 2, 2, 1, 0,
    ]);
    const metrics = collectReportMetrics(runtime, timeline, true);
    expect(metrics.map((m) => m.display)).toEqual(['1:00:03', '25%', '75%']);
    expect(metrics).toEqual(collectReportMetrics(runtime, timeline));
    expect(metrics[1].inputs.map((t) => [t.row, t.seconds])).toEqual([
      ['Open phase', 1],
      ['Mark point', 3],
    ]);
    expect(
      collectReportMetrics(runtime, [], true).map((m) => m.display),
    ).toEqual(['0:00:00', '分母なし', '分母なし']);
    expect(
      collectReportMetrics(runtime, [scene('Pursuit', -1)], true)[0].display,
    ).toBe('算出不可');
    const signals = writerSignals(
      doc,
      [],
      [],
      [
        {
          buttonId: button(doc, 'elapsed').id,
          count: 2,
          durationOutput: '1:00:03',
        },
      ],
    );
    expect(signals?.count?.('output', 'elapsed')).toBeUndefined();
  }
  expect(source).toEqual(before);
});
it('rebinds renamed rows and label IDs without using expression text as syntax', () => {
  const source = open();
  button(source, 'result').name = 'A" OR "B';
  button(source, 'tagCount').name = 'New';
  button(source, 'phase1').name = 'Edited';
  const runtime = resolveRecordingLayout(restore(source));
  const rows = [
    ...timeline,
    scene('New', 1, ['State', 'A" OR "B']),
    scene('Edited', 9),
  ];
  const counts = collectInstanceCounts(runtime, rows, context);
  expect(counts.find((c) => c.name === 'New')).toMatchObject({
    count: 1,
    occurrences: 1,
  });
  expect(
    collectReportMetrics(runtime, rows, true).map((m) => m.display),
  ).toEqual(['1:00:03', '75%', '25%']);
});
it.each(['omittedScriptFields', 'omittedLinkFields'] as const)(
  'rejects incomplete archives with %s',
  (field) => {
    const doc = open();
    doc.nativeDraft![field] = ['unknown'];
    const model = resolveRecordingLayout(doc);
    for (const key of [
      'entryCount',
      'flagRate',
      'tagCount',
      'elapsed',
      'events',
      'phase1',
      'phase2',
    ])
      expect(model.unavailable.has(button(doc, key).id)).toBe(true);
    expect(collectReportMetrics(model, timeline, true)).toEqual([]);
  },
);
it.each([
  'repeated',
  'unavailable',
  'unknown',
  'wrong',
  'empty',
  'overlap',
  'appended',
  'reserved',
])(
  'does not partially arm duration programs when the operand is %s',
  (reason) => {
    const doc = open();
    const a = button(doc, 'phase1'),
      b = button(doc, 'phase2');
    if (reason === 'repeated')
      button(doc, 'result').scriptIdentifier = 'phase1';
    if (reason === 'unavailable')
      doc.nativeDraft!.links = [
        {
          ref: 9999,
          from: b.nativeOrigin!.ref,
          to: a.nativeOrigin!.ref,
          kind: 1,
          unresolved: false,
        },
      ];
    if (reason === 'unknown') b.scriptSource = 'UNKNOWN';
    if (reason === 'wrong') b.scriptSource = a.scriptSource;
    if (reason === 'empty') b.name = ' ';
    if (reason === 'overlap') b.name = a.name;
    if (reason === 'appended') b.scriptSource += '\nEXIT';
    if (reason === 'reserved')
      b.scriptSource = b.scriptSource!.replaceAll('$right', '$this_button');
    const runtime = resolveRecordingLayout(doc);
    for (const item of [a, b])
      expect(runtime.unavailable.has(item.id)).toBe(true);
    expect(
      collectReportMetrics(runtime, timeline, true).map((m) => m.name),
    ).toEqual(['Pursuit']);
  },
);
it('does not apply the new grammar to legacy local actions, ambiguous labels or mixed programs', () => {
  const doc = open();
  button(doc, 'tagCount').scriptIdentifier = 'result';
  button(doc, 'events').scriptSource += '\nSHOW COUNT INSTANCES';
  button(doc, 'elapsed').scriptSource += '\nOPEN "elsewhere"';
  const local = button(doc, 'entryCount');
  delete local.nativeOrigin;
  local.type = 'action';
  const runtime = resolveRecordingLayout(doc);
  for (const key of ['elapsed', 'events', 'entryCount'])
    expect(runtime.unavailable.has(button(doc, key).id)).toBe(true);
  expect(runtime.unavailable.has(doc.buttons[1].id)).toBe(true);
});

it('keeps the numerator evidence with each mirror and exposes only the raw self count state', () => {
  const doc = open();
  const entry = button(doc, 'entryCount').id;
  const meter = button(doc, 'on').id;
  for (const active of [false, true, false]) {
    const model = resolveRecordingLayout(doc, active ? [entry] : []);
    expect(model.statuses.get(meter)).toMatchObject({
      status: 'resolved',
      effects: { show: active ? '1' : '0' },
    });
    const outputs = liveDurationOutputs(model, [
      ...timeline,
      scene('Mark point', 6),
    ]);
    expect(outputs.map((v) => [v.count, v.durationOutput])).toEqual([
      [2, '1:00:03'],
      [1, '10%'],
      [2, '90%'],
    ]);
  }
});

it.each(['', 'versioned-'])('%scomputes the label percentage on its own saved row and never relays a raw numerator', (prefix) => {
  const source = open(prefix);
  const before = structuredClone(source);
  for (const doc of [source, restore(source)]) {
    const rate = button(doc, 'flagRate');
    const model = resolveRecordingLayout(doc);
    expect(button(model.layout!, 'flagRate')).toMatchObject({
      type: 'action',
      nativeOrigin: { shortcut: { keys: 'w' } },
    });
    const output = (items: typeof timeline) => {
      const result = collectInstanceCounts(model, items, context).find(
        (r) => r.buttonId === rate.id,
      )!;
      const [value] = liveButtonCounts([result]);
      expect(
        writerSignals(doc, [], [], [value])?.count?.('output', 'flagRate'),
      ).toBeUndefined();
      return [
        labelPercent(value.count, value.labelRateBase!),
        result.count,
        value.count,
        value.labelRateBase,
      ];
    };
    const stale = writerSignals(
      doc,
      [],
      [],
      [
        { buttonId: rate.id, count: 42 },
        { buttonId: button(doc, 'entryCount').id, count: 4 },
      ],
    );
    expect(stale?.count?.('output', 'flagRate')).toBeUndefined();
    expect(stale?.count?.('named-output', 'Flag')).toBeUndefined();
    expect(stale?.count?.('output', 'entryCount')).toBe(4);
    expect(output(timeline)).toEqual(['分母なし', 0, 0, 0]);
    const missed = scene('Flag', 1, ['Place', 'Outside']);
    const made = scene('Flag', 2, ['Place', 'Inside']);
    const other = scene('Other', 3, ['Place', 'Inside']);
    expect(output([missed, other])).toEqual(['0%', 0, 0, 1]);
    expect(
      output(
        Array.from({ length: 200 }, (_, i) => ({
          ...(i < 29 ? made : missed),
          id: String(i),
        })),
      ),
    ).toEqual(['15%', 29, 29, 200]);
    expect(output([missed, made, other])).toEqual(['50%', 1, 1, 2]);
    expect(output([missed, made, scene('Flag', 4)])).toEqual(['33%', 1, 1, 3]);
    expect(
      output([scene('Flag', 5, ['Place', 'Inside'], ['Result', 'Inside'])]),
    ).toEqual(['200%', 1, 2, 1]);
  }
  expect(source).toEqual(before);
});

it('rebinds label percentage operands after saving renamed buttons, without parsing names', () => {
  const doc = open();
  button(doc, 'inside').name = 'A" OR "B';
  button(doc, 'flagRate').name = 'New';
  const model = resolveRecordingLayout(restore(doc));
  const items = [
    scene('New', 1, ['Place', 'A" OR "B']),
    scene('New', 2, ['Place', 'A']),
    scene('Flag', 3),
  ];
  expect(collectInstanceCounts(model, items, context).at(-1)).toMatchObject({
    row: 'New',
    count: 1,
    occurrences: 1,
    labelRateBase: 2,
  });
  const rate = button(doc, 'flagRate');
  rate.scriptSource = rate.scriptSource!.replace('#"inside"', '"Finished"');
  expect(
    collectInstanceCounts(
      resolveRecordingLayout(restore(doc)),
      [scene('New', 4, ['Place', 'Finished'])],
      context,
    ).at(-1),
  ).toMatchObject({ row: 'New', count: 1, occurrences: 1, labelRateBase: 1 });
});

it.each([
  'row',
  'label',
  'wrong-role',
  'duplicate',
  'duplicate-owner',
  'foreign',
  'literal',
  'reversed',
  'slot',
  'linked',
  'unsupported',
  'trailing',
])('keeps an unresolved %s ratio inert as a whole', (scenario) => {
  const doc = open();
  const rate = button(doc, 'flagRate');
  const operand = button(doc, 'inside');
  if (scenario === 'row')
    rate.scriptSource = rate.scriptSource!.replace(
      '#"flagRate"',
      '#"entryCount"',
    );
  if (scenario === 'label') operand.scriptIdentifier = 'obsolete';
  if (scenario === 'wrong-role')
    rate.scriptSource = rate.scriptSource!.replace(
      '#"inside"',
      '#"entryCount"',
    );
  if (scenario === 'duplicate')
    button(doc, 'elapsed').scriptIdentifier = 'inside';
  if (scenario === 'duplicate-owner')
    button(doc, 'elapsed').scriptIdentifier = 'flagRate';
  if (scenario === 'foreign')
    rate.scriptSource = rate.scriptSource!.replaceAll(
      '#"flagRate"',
      '#"phase2"',
    );
  if (scenario === 'literal')
    rate.scriptSource = rate.scriptSource!.replace('#"inside"', '""');
  if (scenario === 'reversed')
    rate.scriptSource = rate.scriptSource!.replace('$m/$n', '$n/$m');
  if (scenario === 'slot')
    rate.scriptSource = rate.scriptSource!.replaceAll('$n', '$this_button');
  if (scenario === 'linked')
    doc.nativeDraft!.links = [
      {
        ref: 9999,
        from: operand.nativeOrigin!.ref,
        to: button(doc, 'elapsed').nativeOrigin!.ref,
        kind: 1,
        unresolved: false,
      },
    ];
  if (scenario === 'unsupported') operand.scriptSource = 'UNKNOWN';
  if (scenario === 'trailing') rate.scriptSource += '\nUNKNOWN';
  const model = resolveRecordingLayout(doc);
  expect(model.unavailable.has(rate.id)).toBe(true);
  expect(
    collectInstanceCounts(model, timeline, context).some(
      (r) => r.buttonId === rate.id,
    ),
  ).toBe(false);
});
