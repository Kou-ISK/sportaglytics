import { it, expect } from 'vitest';
import { chartCells } from './chartCells';
import { resolveRecordingLayout } from './nativeRecordingEdges';
import { collectInstanceCounts } from './instanceCounts';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from '../gateways/codeWindowRuntimeFileGateway';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { isReportChartView } from '../../../../../types/settings/reportChartView';

const input = { row: 'Play', name: 'Play', buttonId: 'b', count: 4 };
const sample = {
  actionName: 'Play',
  id: 'p',
  startTime: 0,
  endTime: 3,
  memo: '',
  labels: [
    { name: 'a', group: 'X' },
    { name: 'a', group: 'X' },
    { name: 'a', group: 'other' },
    { name: 'b', group: 'Y' },
  ],
};
const heat = {
  style: 'heatMap',
  xAxis: 'X',
  yAxis: 'Y',
  labels: 'both',
} as const;
it('uses a unique group/value on both axes and keeps the exact input selection', () => {
  const timeline = [
    sample,
    { ...sample, id: '2', startTime: 1 },
    {
      ...sample,
      id: '3',
      labels: [...sample.labels, { name: 'b', group: 'X' }],
    },
    { ...sample, id: '4', labels: sample.labels.slice(1, 3) },
    { ...sample, id: '5', actionName: 'Other' },
  ];
  const data = chartCells(
    timeline,
    [
      input,
      {
        ...input,
        times: [{ field: 'startTime', comparison: '>', seconds: 0 }],
      },
    ],
    heat,
  )!;
  expect(data.read(0, 'a', 'b').map((i) => i.id)).toEqual(['p', '2']);
  expect(data.read(1, 'a', 'b').map((i) => i.id)).toEqual(['2']);
  expect(data.omitted).toEqual([2, 0]);
  expect(chartCells([sample, sample], [input], heat)).toBeUndefined();
  expect(
    chartCells(timeline, [input], {
      style: 'stackedBar',
      labels: 'value',
      categoryGroup: 'X',
    })?.read(0, 'a'),
  ).toHaveLength(3);
  expect(isReportChartView({ ...heat, xAxis: 'Y' })).toBe(false);
  expect(isReportChartView({ ...heat, categoryGroup: 'Z' })).toBe(false);
  expect(isReportChartView({ ...heat, style: 'bar' })).toBe(false);
});
const box = { x: 0, y: 0, width: 55, height: 40 };
const layout: CodeWindowLayout = {
  id: 'cw',
  name: 'Choices',
  canvasWidth: 200,
  canvasHeight: 100,
  buttons: [
    {
      ...box,
      id: 'switch',
      type: 'toggle',
      name: 'Choice',
      scriptIdentifier: 'toggle',
      hotkey: 't',
      scriptSource:
        '$s = ($this_button)\nif (button $s state = 1, button color #\"paint\")',
    },
    {
      ...box,
      id: 'ink',
      type: 'inactive',
      name: 'Title',
      scriptIdentifier: 'paint',
      color: '#3355aa',
    },
    {
      ...box,
      id: 'movie',
      type: 'movie',
      name: 'Review',
      scriptSource:
        '$s = INSTANCES WHERE ROW = \"Play\"\nSHOW COUNT $s\nSHOW $s',
    },
    {
      ...box,
      id: 'detail',
      name: 'Value',
      type: 'label',
      labelValue: 'Initial',
      scriptSource:
        'IF (BUTTON #\"toggle\" STATE = 1, RENAME \"Pressed\", RENAME \"Released\")',
    },
  ],
};
it('only enables a whole self highlight with a unique inert palette and an explicit local switch', () => {
  const file = createCodeWindowFilePayload(layout);
  expect(file.version).toBe(8);
  expect(isCodeWindowFilePayload(file)).toBe(true);
  expect(isCodeWindowFilePayload({ ...file, version: 6 })).toBe(false);
  for (const buttonLinks of [
    [null],
    [
      {
        id: 'x',
        fromButtonId: 'detail',
        toButtonId: 'switch',
        type: 'unknown',
      },
    ],
    [{ id: 'x', fromButtonId: 'detail', toButtonId: 'ink', type: 'activate' }],
  ]) {
    expect(
      isCodeWindowFilePayload({ ...file, layout: { ...layout, buttonLinks } }),
    ).toBe(false);
  }
  const render = (data: CodeWindowLayout) =>
    resolveRecordingLayout(data, ['switch']);
  const on = render(JSON.parse(JSON.stringify(file)).layout);
  expect(on.unavailable).toEqual(new Set(['ink', 'movie']));
  expect(on.statuses.get('switch')).toMatchObject({
    status: 'resolved',
    effects: { color: '#3355aa' },
  });
  expect(on.layout?.buttons.at(-1)?.labelValue).toBe('Pressed');
  expect(
    resolveRecordingLayout(layout).layout?.buttons.at(-1)?.labelValue,
  ).toBe('Released');
  expect(
    collectInstanceCounts(on, [sample], { team1Name: '', team2Name: '' }, true),
  ).toMatchObject([{ buttonId: 'movie', count: 1 }]);
  for (const change of [
    (l: CodeWindowLayout) => (l.buttons[0].scriptSource += '\nUNKNOWN'),
    (l: CodeWindowLayout) => (l.buttons[1].type = 'action'),
    (l: CodeWindowLayout) => (l.buttons[1].scriptSource = 'SHOW 1'),
    (l: CodeWindowLayout) =>
      l.buttons.push({ ...l.buttons[1], id: 'duplicate' }),
  ]) {
    const copy = structuredClone(layout);
    change(copy);
    expect(render(copy).unavailable.has('switch')).toBe(true);
  }
  const invalid = structuredClone(layout);
  invalid.buttons[2].scriptSource += '\nUNKNOWN';
  expect(render(invalid).reportOnly?.has('movie')).toBe(false);
  invalid.buttons[2].hotkey = 'Space';
  expect(isCodeWindowFilePayload(createCodeWindowFilePayload(invalid))).toBe(
    false,
  );
});

it('bins numeric axes, retains empty cells and uses the exact input IDs at boundaries', () => {
  const grid = {
    xMax: 100,
    yMax: 68,
    columns: 2,
    rows: 2,
    origin: 'bottomRight',
  } as const;
  const view = { ...heat, grid };
  const points = [
    ['0', '0'],
    ['49.95', '34'],
    ['50', '34'],
    ['100', '68'],
    ['100.1', '10'],
    ['', '2'],
    ['0', '12m'],
    ['-1', '2'],
  ].map(([x, y], i) => ({
    ...sample,
    id: String(i),
    labels: [
      { group: 'X', name: x },
      { group: 'Y', name: y },
    ],
  }));
  const bins = chartCells(points, [input], view)!;
  expect(bins.columns).toEqual(['[50, 100]', '[0, 50)']);
  expect(bins.rows).toEqual(['[34, 68]', '[0, 34)']);
  expect(bins.read(0, bins.columns[0], bins.rows[0])).toEqual(
    points.slice(2, 4),
  );
  expect(bins.read(0, bins.columns[1], bins.rows[1])).toEqual([points[0]]);
  expect(bins.read(0, bins.columns[0], bins.rows[1])).toEqual([]);
  expect(bins.omitted).toEqual([4]);
  expect(isReportChartView(view)).toBe(true);
  for (const bad of [
    { rows: 33 },
    { columns: 0 },
    { xMax: '100' },
    { yMax: NaN },
    { origin: 1 },
    { type: 5 },
  ])
    expect(isReportChartView({ ...view, grid: { ...grid, ...bad } })).toBe(
      false,
    );
  expect(isReportChartView({ ...view, style: 'stackedBar' })).toBe(false);
  expect(
    chartCells(points, [input, input], {
      ...view,
      grid: { ...grid, columns: 32, rows: 32 },
    }),
  ).toBeUndefined();
});

it('puts a decimal on the displayed boundary into the higher cell', () => {
  const point = {
    ...sample,
    labels: [
      { group: 'X', name: '4.1' },
      { group: 'Y', name: '1' },
    ],
  };
  const bins = chartCells([point], [input], {
    ...heat,
    grid: { xMax: 123, yMax: 10, columns: 30, rows: 1, origin: 'topLeft' },
  })!;
  expect(bins.read(0, '[4.1, 8.2)', '[0, 10]')).toEqual([point]);
});

it('restores signed fractional axes and matches displayed boundaries to the same scenes', () => {
  const grid = {
    xMin: 0.1,
    xMax: 0.5,
    yMin: -2.5,
    yMax: 0,
    columns: 2,
    rows: 2,
    origin: 'topRight',
  } as const;
  const points = [
    ['0.3', '-1.25'],
    ['0.1', '-2.5'],
    ['0.5', '0'],
    ['0', '0'],
    ['0.4', '0.1'],
  ].map(([x, y], i) => ({
    ...sample,
    id: String(i),
    labels: [
      { group: 'X', name: x },
      { group: 'Y', name: y },
    ],
  }));
  const view = JSON.parse(JSON.stringify({ ...heat, grid }));
  expect(isReportChartView(view)).toBe(true);
  const bins = chartCells(points, [input], view)!;
  expect(bins.columns).toEqual(['[0.3, 0.5]', '[0.1, 0.3)']);
  expect(bins.read(0, bins.columns[0], '[-1.25, 0]')).toEqual([
    points[0],
    points[2],
  ]);
  expect(bins.read(0, bins.columns[1], '[-2.5, -1.25)')).toEqual([points[1]]);
  expect(bins.omitted).toEqual([2]);
  for (const yMin of [null, '0', 2, 0, Infinity])
    expect(isReportChartView({ ...view, grid: { ...grid, yMin } })).toBe(false);
});
