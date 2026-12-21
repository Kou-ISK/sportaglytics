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
import { writerSignals } from '../domain/linkedLabelWindow';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';

const open = () =>
  makeNativeDraft(
    Buffer.from(
      readFileSync('electron/src/sportscodeWindow/Stats.synthetic.b64', 'utf8'),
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
it('opens archived Codes with stable keys, separates matching occurrences and evidence, and resolves paired duration percentages', () => {
  const source = open();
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
    ]);
    expect(liveButtonCounts(totals).map((t) => t.count)).toEqual([
      2, 3, 2, 2, 1,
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
