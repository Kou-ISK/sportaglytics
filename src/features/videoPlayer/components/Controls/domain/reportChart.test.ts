import { matchesCount } from './instanceCounts';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { isCodeWindowFilePayload } from '../gateways/codeWindowRuntimeFileGateway';
import { parseReportChart } from '../../../../../shared/codeWindowScript/reportChart';
import { resolveRecordingLayout } from './nativeRecordingEdges';
import { collectReportMetrics } from './reportMetrics';

function archive() {
  const bytes = Buffer.from(
    readFileSync(
      'electron/src/sportscodeWindow/instance-count.synthetic.b64',
      'utf8',
    ),
    'base64',
  );
  const original = Buffer.from(bytes);
  const source = makeNativeDraft(bytes, 'Archive');
  const saved = JSON.stringify(source);
  const copy: unknown = JSON.parse(saved);
  if (!isCodeWindowFilePayload(copy)) throw Error('Bad fixture');
  expect(bytes).toEqual(original);
  return { layout: copy.layout, saved };
}
const sample = (actionName: string, endTime: number) => ({
  actionName,
  id: actionName,
  startTime: 0,
  endTime,
  memo: '',
  labels: [
    { name: 'Other', group: 'X' },
    { name: 'Other', group: 'Y' },
    { name: 'Pass' },
  ],
});
it('evaluates ordered count and share series on reopened data without granting a role', () => {
  const { layout, saved } = archive();
  const model = resolveRecordingLayout(layout);
  const series = layout.buttons.filter((b) =>
    b.scriptSource?.includes('CHART ('),
  );
  expect(series).toHaveLength(2);
  for (const b of series) {
    expect(model.unavailable.has(b.id)).toBe(true);
    expect(model.metrics?.has(b.id), b.name).toBe(true);
    expect(
      model.layout?.buttons.find((p) => p.id === b.id)?.hotkey,
    ).toBeUndefined();
  }
  const metrics = (rows: ReturnType<typeof sample>[]) =>
    collectReportMetrics(model, rows).filter((r) =>
      series.some((b) => b.id === r.buttonId),
    );
  const [a, b] = metrics([sample('Carry', 1), sample('Scrum', 3)]);
  expect(a.points).toEqual([
    { name: 'From set', fill: 'rgb(255, 0, 0)', value: 1, display: '1件' },
    { name: 'From phase', fill: 'rgb(0, 102, 204)', value: 1, display: '1件' },
  ]);
  expect(b.points?.map((p) => p.display)).toEqual(['75%', '25%']);
  expect(b.inputs.map((p) => [p.row, p.count, p.seconds])).toEqual([
    ['Scrum', 1, 3],
    ['Carry', 1, 1],
  ]);
  expect(metrics([sample('Carry', 2)])[1].points?.map((p) => p.value)).toEqual([
    0, 100,
  ]);
  expect(metrics([]).map((m) => m.display)).toEqual([
    'From set 0件 / From phase 0件',
    '分母なし',
  ]);
  expect(layout).toEqual(JSON.parse(saved).layout);
});
it('does not accept partial programs, mismatched footage, uncertain palettes or omitted fields', () => {
  const { layout } = archive();
  const graph = layout.buttons.find((b) => b.name === 'Pass graph')!;
  const share = layout.buttons.find((b) => b.name === 'Segment share')!;
  const source = graph.scriptSource!;
  const percent = share.scriptSource!.replace(/#"\w+"/g, '(0,50,100)');
  expect(parseReportChart(percent)).toBeDefined();
  for (const invalid of [
    source + '\nUNKNOWN',
    source.replace(', $one)', ', $two)'),
    source.replace('100', '101'),
    source.replace('$two =', '$ONE ='),
    source.replace('"Scrum"', '#"Scrum"'),
    source.replace('COUNT $one', 'COUNT $two'),
    percent.replace('$b / $den', '$b / $a'),
    percent.replace('"Other"', '"Second"'),
    percent.replace('$rb,', '$ra,'),
  ])
    expect(parseReportChart(invalid), invalid).toBeUndefined();
  layout.buttons.push({
    ...layout.buttons.find((b) => b.scriptIdentifier === 'above')!,
    id: 'other',
  });
  expect(resolveRecordingLayout(layout).metrics?.has(share.id)).toBe(false);
  layout.nativeDraft!.omittedLinkFields.push('missing');
  expect(resolveRecordingLayout(layout).metrics?.has(graph.id)).toBe(false);
});

it('binds saved row IDs only on the same document and keeps label/group/time filters for the player', () => {
  const { layout } = archive();
  const row = layout.buttons.find(
    (b) =>
      b.nativeOrigin?.role === 'code' &&
      !layout.nativeDraft?.links.some(
        (l) => l.from === b.nativeOrigin?.ref || l.to === b.nativeOrigin?.ref,
      ),
  )!;
  delete row.scriptSource;
  row.name = 'Marked';
  row.scriptIdentifier = 'rowRef';
  const graph = layout.buttons.find((b) => b.name === 'Pass graph')!;
  graph.reportChartView = { style: 'pie', labels: 'share' };
  graph.scriptSource = [
    '$a = "Pass" AND "Other" WHERE ROW = #"rowRef" AND START TIME < 3',
    'CHART (COUNT $a, "One", COLOR (20,40,60), $a)',
    '$b = "Other" WHERE GROUP = "X" AND ROW = "Carry"',
    'CHART (COUNT $b, "Two", COLOR (60,40,20), $b)',
  ].join('\n');
  const input = [
    sample(row.name, 2),
    { ...sample(row.name, 5), id: 'edge', startTime: 3 },
    { ...sample(row.name, 1), id: 'wrong-label', labels: [{ name: 'Pass' }] },
    sample('Carry', 2),
    {
      ...sample('Carry', 3),
      id: 'wrong-group',
      labels: [{ group: 'Y', name: 'Other' }],
    },
  ];
  const projection = resolveRecordingLayout(layout);
  const [result] = collectReportMetrics(projection, input).filter(
    (r) => r.buttonId === graph.id,
  );
  expect(result.points?.map((p) => p.value)).toEqual([1, 1]);
  expect(result.chartView).toEqual(graph.reportChartView);
  expect(
    result.inputs.map((filter) =>
      input
        .filter((scene) => matchesCount(scene, filter))
        .map((scene) => scene.id),
    ),
  ).toEqual([[row.name], ['Carry']]);
  expect(projection.unavailable.has(graph.id)).toBe(true);
  expect(
    collectReportMetrics(projection, input.slice(1)).find(
      (r) => r.buttonId === graph.id,
    )?.points?.[0].value,
  ).toBe(0);
  const original = graph.scriptSource;
  for (const button of [graph, row]) {
    const flag = button.nativeOrigin!.scriptRegularExpression;
    for (const unknown of [true, 'unreadable'] as const) {
      button.nativeOrigin!.scriptRegularExpression = unknown;
      expect(resolveRecordingLayout(layout).metrics?.has(graph.id)).toBe(false);
    }
    button.nativeOrigin!.scriptRegularExpression = flag;
  }
  for (const invalid of [
    original.replace('AND "Other"', 'AND "Other" OR "Pass"'),
    original.replace('START TIME < 3', 'START TIME < $a'),
    original.replace('rowRef', 'missing'),
    original.replace(', $a)', ', $b)'),
    original + '\nPUSH BUTTON DOWN "other"',
  ]) {
    graph.scriptSource = invalid;
    expect(resolveRecordingLayout(layout).metrics?.has(graph.id)).toBe(false);
  }
  graph.scriptSource = original;
  layout.buttons.push({
    id: 'duplicate',
    type: 'action',
    name: 'Extra',
    scriptIdentifier: 'rowRef',
    x: 0,
    y: 0,
    width: 5,
    height: 5,
  });
  expect(resolveRecordingLayout(layout).metrics?.has(graph.id)).toBe(false);
  row.scriptIdentifier = 'newId';
  expect(resolveRecordingLayout(layout).metrics?.has(graph.id)).toBe(false);
});
