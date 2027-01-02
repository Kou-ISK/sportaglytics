import { evaluateMetric } from '../../../../../shared/codeWindowScript/metricValue';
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

it('reopens read-only charts with observed presentation fields and explicit literal flags', () => {
  const { layout } = archive();
  const graph = layout.buttons.find((b) => b.name === 'Pass graph')!;
  const draft = layout.nativeDraft!;
  draft.omittedScriptFields = ['script_regular_expression'];
  for (const b of layout.buttons)
    b.nativeOrigin!.scriptRegularExpression = false;
  draft.omittedWindowFields = [
    'm_windowOpacity',
    'm_linkVisibilityMode',
    'm_showIPadGuides',
    'm_backgroundImageFillType',
  ];
  Object.assign(draft, {
    windowOpacityRaw: 1,
    linkVisibilityModeRaw: 0,
    showIPadGuidesRaw: false,
    backgroundImageFillTypeRaw: 3,
  });
  graph.scriptSource = [
    '$g = instances where group = "Y"',
    '$e = "Pass" where row != "A" and start time < 3',
    '$n = NOT "Other"',
    'CHART (COUNT $e, "Excluded", COLOR (100,0,0), $e)',
    'CHART (COUNT $g, "Groups", COLOR (0,50,100), $g)',
    'CHART (COUNT $n, "Complement", COLOR (0,0,100), $n)',
  ].join('\n');
  const bytes = JSON.stringify({ version: 4, layout });
  const copy = JSON.parse(bytes);
  expect(isCodeWindowFilePayload(copy)).toBe(true);
  const projection = resolveRecordingLayout(copy.layout);
  const timeline = [
    sample('A', 2),
    sample('B', 3),
    { ...sample('C', 5), startTime: 3, labels: [{ name: 'Pass' }] },
  ];
  const result = collectReportMetrics(projection, timeline).find(
    (r) => r.buttonId === graph.id,
  )!;
  expect(result.points?.map((p) => p.value)).toEqual([1, 2, 1]);
  expect(
    result.inputs.map((f) =>
      timeline.filter((item) => matchesCount(item, f)).map((item) => item.id),
    ),
  ).toEqual([['B'], ['A', 'B'], ['C']]);
  expect(projection.unavailable.has(graph.id)).toBe(true);
  expect(JSON.stringify(copy)).toBe(bytes);
  expect(
    collectReportMetrics(projection, timeline.slice(1))
      .find((r) => r.buttonId === graph.id)
      ?.points?.map((p) => p.value),
  ).toEqual([1, 1, 1]);
  const denied = () =>
    expect(resolveRecordingLayout(layout).metrics?.has(graph.id)).toBe(false);
  delete draft.showIPadGuidesRaw;
  denied();
  draft.showIPadGuidesRaw = false;
  for (const fields of [
    draft.omittedWindowFields,
    draft.omittedScriptFields,
    draft.omittedLinkFields,
  ]) {
    fields.push('unknown');
    denied();
    fields.pop();
  }
  const flag = graph.nativeOrigin!;
  for (const state of [true, undefined, 'unreadable'] as const) {
    flag.scriptRegularExpression = state;
    denied();
  }
  flag.scriptRegularExpression = false;
  const literal = graph.scriptSource;
  for (const invalid of [
    literal.replace('NOT "Other"', 'instances where row = ($THIS_BUTTON)'),
    literal.replace(', $e)', ', $g)'),
    literal + '\nPUSH BUTTON DOWN "B"',
  ]) {
    graph.scriptSource = invalid;
    denied();
  }
});

it('keeps plain strings and local or nonliteral aliases out of imported scene sets', () => {
  const { layout } = archive();
  const graph = layout.buttons.find((b) => b.name === 'Pass graph')!;
  const ref = layout.buttons.find(
    (b) =>
      b.nativeOrigin?.role === 'label' &&
      !layout.nativeDraft!.links.some(
        (l) => l.from === b.nativeOrigin?.ref || l.to === b.nativeOrigin?.ref,
      ),
  )!;
  delete ref.scriptSource;
  ref.scriptIdentifier = 'sourceTag';
  ref.name = 'Event';
  layout.buttons.push({
    id: 'added',
    type: 'label',
    name: 'Other',
    labelValue: 'Local',
    scriptIdentifier: 'addedTag',
    x: 0,
    y: 0,
    width: 32,
    height: 32,
  });
  const paired = (id: string) =>
    '$clips = #"' + id + '" AND "Won"\nSHOW COUNT $clips\nSHOW $clips';
  const allowed = () =>
    resolveRecordingLayout(layout).reportOnly?.has(graph.id);
  graph.scriptSource = paired('addedTag');
  expect(allowed()).toBeFalsy();
  graph.scriptSource = paired('sourceTag');
  expect(allowed()).toBe(true);
  ref.nativeOrigin!.scriptRegularExpression = true;
  expect(allowed()).toBeFalsy();
  expect(
    parseReportChart('$x = "Pass"\nCHART (COUNT $x, "A", COLOR (100,0,0), $x)'),
  ).toBeUndefined();
});

it('rebinds archived chart rows after reorder including empty rows and keeps the exact evidence', () => {
  const { layout } = archive();
  const b = layout.buttons.find((item) =>
    item.scriptSource?.includes('CHART ('),
  )!;
  b.scriptSource = [
    '$a = instances where row >= 3 and end time <= 2',
    '$b = instances where group = "X" and row = 2',
    'CHART (COUNT $a, "Later", COLOR (100,0,0), $a)',
    'CHART (COUNT $b, "Earlier", COLOR (0,0,0), $b)',
  ].join('\n');
  const model = resolveRecordingLayout(JSON.parse(JSON.stringify(layout)));
  expect(model.unavailable.has(b.id)).toBe(true);
  const items = [sample('Three', 1), sample('Two', 3), sample('Orphan', 1)];
  const inputs = (names: string[]) =>
    collectReportMetrics(
      model,
      items,
      false,
      names.map((name) => ({ name })),
    )
      .find((r) => r.buttonId === b.id)
      ?.inputs.map((input) => [
        input.count,
        items
          .filter((scene) => matchesCount(scene, input))
          .map((item) => item.id),
      ]);
  expect(inputs(['Empty', 'Two', 'Three'])).toEqual([
    [1, ['Three']],
    [1, ['Two']],
  ]);
  expect(inputs(['Empty', 'Three', 'Two'])).toEqual([
    [0, []],
    [1, ['Three']],
  ]);
  expect(inputs(['Empty', 'Two', 'Two'])).toBeUndefined();
  expect(inputs([])).toBeUndefined();
});

it('keeps the same scene identities for the two sides of a repeat-count boundary', () => {
  const { layout } = archive();
  const graph = layout.buttons.find((b) => b.name === 'Pass graph')!;
  graph.scriptSource = [
    '$a = INSTANCES ("Move" < 4 AND "Finish") WHERE ROW = "Phase"',
    '$b = INSTANCES ("Move" >= 4 AND "Finish") WHERE ROW = "Phase"',
    'CHART (COUNT $a, "Few", COLOR (20,40,60), $a)',
    'CHART (COUNT $b, "Many", COLOR (60,40,20), $b)',
  ].join('\n');
  const input = [0, 3, 4, 5, 2, 3].map((n, i) => ({
    ...sample(i === 5 ? 'Another' : 'Phase', 3),
    id: String(i),
    labels: [
      ...Array.from({ length: n }, () => ({ name: 'Move' })),
      ...(i === 4 ? [] : [{ name: 'Finish' }]),
    ],
  }));
  const model = resolveRecordingLayout(layout);
  const result = collectReportMetrics(model, input).find(
    (r) => r.buttonId === graph.id,
  )!;
  expect(result.points?.map((p) => p.value)).toEqual([2, 2]);
  expect(
    result.inputs.map((filter) =>
      input.filter((scene) => matchesCount(scene, filter)).map((s) => s.id),
    ),
  ).toEqual([
    ['0', '1'],
    ['2', '3'],
  ]);
  expect(model.unavailable.has(graph.id)).toBe(true);
  expect(
    parseReportChart(graph.scriptSource.replace('60), $a', '60), $b')),
  ).toBeUndefined();
});

it('keeps the exact period, phase and row in each linked series when changing display order', () => {
  const { layout } = archive();
  const graph = layout.buttons.find((b) => b.name === 'Pass graph')!;
  graph.scriptSource = [
    '$a = "Period":"First" AND "Attack" WHERE ROW = "Entry"',
    '$b = "Period":"Second" WHERE ROW = "Entry"',
    'CHART (COUNT $b, "Later", COLOR (20,40,60), $b)',
    'CHART (COUNT $a, "Earlier", COLOR (60,40,20), $a)',
  ].join('\n');
  const input = [
    ['First', 'Attack'],
    ['First', 'Defense'],
    ['Second', 'Attack'],
    ['Second', 'Defense'],
    ['First', 'Attack'],
    ['Second', 'Attack'],
  ].map(([period, name], i) => ({
    ...sample(i === 5 ? 'Exit' : 'Entry', i + 1),
    id: 'clip' + i,
    labels: [
      { group: i === 4 ? 'Other' : 'Period', name: period },
      { group: 'Phase', name },
    ],
  }));
  const result = collectReportMetrics(
    resolveRecordingLayout(layout),
    input,
  ).find((r) => r.buttonId === graph.id)!;
  expect(result.points?.map((p) => p.value)).toEqual([2, 1]);
  expect(result.linkedSeries).toEqual([true, true]);
  expect(
    result.inputs.map((filter) =>
      input
        .filter((scene) => matchesCount(scene, filter))
        .map((scene) => scene.id),
    ),
  ).toEqual([['clip2', 'clip3'], ['clip0']]);
  expect(
    parseReportChart(graph.scriptSource.replace(', $b)', ', $a)')),
  ).toBeUndefined();
});

it('resolves linked series from two group/value pairs without falling back to the row', () => {
  const { layout } = archive();
  const graph = layout.buttons.find((b) => b.name === 'Pass graph')!;
  graph.scriptSource = [
    '$a = "Period":"First" AND "Phase":"Attack" WHERE ROW = "Entry"',
    '$b = "Period":"Second" AND "Phase":"Attack" WHERE ROW = "Entry"',
    'CHART (COUNT $b, "Later", COLOR (20,40,60), $b)',
    'CHART (COUNT $a, "Earlier", COLOR (60,40,20), $a)',
  ].join('\n');
  const input = ['First', 'Second', 'Second', 'Second', 'First', 'Second'].map(
    (name, i) => ({
      ...sample(i === 5 ? 'Exit' : 'Entry', i + 1),
      id: String(i),
      labels: [
        { group: 'Period', name },
        {
          group: i === 2 ? 'Marker' : 'Phase',
          name: i === 4 ? 'Defense' : 'Attack',
        },
      ],
    }),
  );
  const model = resolveRecordingLayout(layout);
  const read = () =>
    collectReportMetrics(model, input).find((r) => r.buttonId === graph.id);
  const result = read()!;
  expect(result.points?.map((p) => p.value)).toEqual([2, 1]);
  expect(
    result.inputs.map((filter) =>
      input
        .filter((scene) => matchesCount(scene, filter))
        .map((scene) => scene.id),
    ),
  ).toEqual([['1', '3'], ['0']]);
  input[1].labels.push(input[1].labels[0]);
  expect(read()).toBeUndefined();
  expect(
    parseReportChart(graph.scriptSource.replaceAll('"Phase"', '"Period"')),
  ).toBeUndefined();
});

it('shares one explicit denominator across multiple rows and keeps scalar counts unlinked', () => {
  const terms = ['a', 'b', 'c'];
  const script = [
    ...terms.map(
      (x) => '$' + x + ' = LENGTH INSTANCES AND "Other" WHERE ROW="' + x + '"',
    ),
    '$total=$a+$b+$c',
    ...terms.flatMap((x) => [
      '$ratio' + x + '=$' + x + '/$total*100',
      '$out' + x + '=ROUND($ratio' + x + ',1)',
    ]),
    ...terms.map((x) => 'CHART($out' + x + ', "' + x + '", COLOR(0,50,100))'),
  ].join('\n');
  const model = parseReportChart(script)!;
  expect(model.chart).toHaveLength(3);
  expect(
    evaluateMetric(
      model,
      (m) => ({ a: 1, b: 2, c: 5 })[m.query.row ?? ''],
    ).points?.map((p) => p.display),
  ).toEqual(['12.5%', '25%', '62.5%']);
  expect(evaluateMetric(model, () => 0).display).toBe('分母なし');
  const declarations = script.split('\n');
  const reordered = parseReportChart(
    [
      ...declarations.slice(0, 3),
      '$total=$c+$a+$b',
      ...declarations.slice(6, 10),
      ...declarations.slice(4, 6),
      declarations[12],
      declarations[11],
      declarations[10],
    ].join('\n'),
  )!;
  expect(
    evaluateMetric(
      reordered,
      (m) => ({ a: 1, b: 2, c: 5 })[m.query.row ?? ''],
    ).points?.map((p) => p.display),
  ).toEqual(['62.5%', '25%', '12.5%']);
  expect(reordered.chart?.every((point) => !point.linked)).toBe(true);
  for (const bad of [
    script.replace('$c/$total', '$a/$total'),
    script.replace('$a+$b+$c', '$a+$b+$b'),
    script.replace('"c"', '"a"'),
    script.replace('$outc,', '$outa,'),
  ])
    expect(parseReportChart(bad)).toBeUndefined();
  const simple =
    '$x=COUNT "Other" WHERE ROW="a"\nCHART($x,"One",COLOR(0,0,100))';
  const single = parseReportChart(simple)!;
  expect(single.chart?.[0].linked).toBeFalsy();
  expect(evaluateMetric(single, () => 3).display).toBe('One 3件');
  expect(parseReportChart(simple.replace('100))', '100),$x)'))).toBeUndefined();
});

it('uses a static local Code ID for passive counts without authorizing a movie or a write',()=>{
  const layout = {
    id: 'local', name: 'Local', canvasWidth: 120, canvasHeight: 60, buttons: [
      {id:'code',type:'action' as const,name:'Build',scriptIdentifier:'row',x:0,y:0,width:60,height:60},
      {id:'count',type:'inactive' as const,name:'Total',x:60,y:0,width:60,height:60,
        scriptSource:'$r=BUTTON NAME "row"\nSHOW COUNT "Result":"Won" WHERE ROW=$r'},
    ],
  };
  const read=()=>resolveRecordingLayout(layout);
  const projection=read();
  expect(projection.reportOnly?.get('count')).toMatchObject({
    kind:'row',row:'Build',group:{name:'Result',value:'Won'},displayOnly:true,
  });
  expect(projection.clipPreviews?.has('count')).not.toBe(true);
  layout.buttons[0].name='Carry';
  expect(read().reportOnly?.get('count')).toMatchObject({row:'Carry'});
});

it('keeps a label ID followed by a row predicate as the linked set', () => {
  const source = '$x=#"won" WHERE ROW="Build"\nCHART(COUNT $x,"Won",COLOR(0,100,0),$x)';
  const names = {row:new Map<string,string>(), label:new Map([['won','Pass']])};
  const model = parseReportChart(source, undefined, names)!;
  expect(model.chart?.[0].linked).toBe(true);
  const input = [sample('Build',3),sample('Other',5),{...sample('Build',9),labels:[]}];
  const result = evaluateMetric(model, m => input.filter(s => matchesCount(s,m.query)).length);
  expect(result.points?.[0].value).toBe(1);
  expect(parseReportChart(source)).toBeUndefined();
});
