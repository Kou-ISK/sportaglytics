// @vitest-environment jsdom
import { PooledMetric } from './PooledMetric';
import { PooledSelections } from './PooledSelections';
import type { CodeWindowLayout } from '../../../types/settings/coreTypes';
import { CombinedChart } from './CombinedChart';
import { Table, TableBody } from '@mui/material';
import { MatrixBodyRow } from '../components/Analytics/AnalysisPanel/components/MatrixBodyRow';
import { buildHierarchicalMatrix } from '../../../utils/matrixBuilder';
import { resolveMediaTime } from '../../../shared/media/mediaTimeline';
import type { TimelineData } from '../../../types/timeline/core';
import { reportSpan } from './reportSpan';
import { reportReel } from '../components/Controls/domain/reportReel';
import { pooledMeasurement,aggregateChart, scopedScenes } from '../components/Controls/domain/aggregateChart';
import { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ReportCard } from '../../../types/settings/codeWindowReport';
import type { ReportPackage } from '../../../types/ipc/reportPackage';
import { poolRates, ReportPool } from './ReportPool';

afterEach(cleanup);
const hit = { group: 'Result', name: 'Won' };
const card: ReportCard = {
  id: 'rate',
  title: 'Won',
  width: 1,
  definition: { row: 'Set', population: 'row', success: [hit], eligible: [] },
};
function sample(hits: number, total: number, offset: number, media = true) {
  const t: ReportPackage['timelines'][number] = {
    name: 'Match',
    document: {
      version: 2,
      rows: [],
      instances: Array.from({ length: total }, (_, n) => ({
        actionName: 'Set',
        id: String(n),
        startTime: offset + n,
        endTime: offset + n + 1,
        memo: '',
        labels: n < hits ? [hit] : [],
      })),
    },
  };
  const pkg: ReportPackage = {
    title: 'Match',
    teams: [],
    timelines: [t],
    angles: media
      ? [
          {
            name: 'Main',
            clips: [
              { id: 'scene', source: 'movie.mp4', timelineStartSeconds: 0 },
            ],
            offsetSeconds: 0,
          },
        ]
      : [],
  };
  return { t, pkg, title: 'Match ' + offset };
}
it('pools actual label counts, preserving the package and timeline when IDs recur', () => {
  const options = [sample(6, 8, 0), sample(1, 4, 40)];
  const before = JSON.stringify(options);
  const preview = vi.fn();
  render(<ReportPool cards={[card]} options={options} preview={preview} />);
  expect(screen.getByText(/全タイムライン合計 7\/12 · 58.3%/)).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: /Match 40 · 1\/4 の場面/ }),
  );
  expect(preview).toHaveBeenCalledWith(1, [
    expect.objectContaining({ id: '0', startTime: 40 }),
  ]);
  fireEvent.click(screen.getByRole('button', { name: /Match 0 の分母/ }));
  expect(preview.mock.calls[1][0]).toBe(0);
  expect(preview.mock.calls[1][1]).toHaveLength(8);
  expect(JSON.stringify(options)).toBe(before);
});
it('rejects ambiguous identity or unknown vocabulary; keeps non-video timelines in totals', () => {
  const a = sample(6, 8, 0),
    b = sample(1, 4, 40, false);
  expect(poolRates([a, b], card)).toMatchObject({
    hits: 7,
    total: 12,
    rows: [{ playable: true }, { playable: false }],
  });
  expect(poolRates([a, sample(0, 4, 40)], card)).toBeUndefined();
  b.t.document.instances[1].id = '0';
  expect(poolRates([a, b], card)).toBeUndefined();
});

const swatch = {
  type: 'inactive' as const,
  id: 'paint',
  scriptIdentifier: 'paint',
  name: 'Tint',
  color: '#235abc',
  x: 10,
  y: 12,
  width: 60,
  height: 25,
};
function chartDoc(source: string): CodeWindowLayout {
  return {
    id: 'single',
    name: 'stats',
    canvasHeight: 300,
    canvasWidth: 400,
    buttons: [
      { ...swatch },
      {
        ...swatch,
        scriptIdentifier: 'chart',
        id: 'plot',
        name: 'Graph',
        scriptSource: source,
      },
    ],
  };
}
const wins =
  '$a="Won" where row="Set"\nCHART(count $a,"Won",color #"paint",$a)';

it('binds one authored static swatch, never granting its chart an action', () => {
  const doc = chartDoc(wins);
  const view = resolveRecordingLayout(structuredClone(doc));
  expect(view.unavailable.has('plot')).toBe(true);
  expect(view.metrics?.get('plot')?.chart?.[0].fill).toBe('#235abc');
  for (const replacement of [
    { ...swatch, scriptSource: 'SHOW 5' },
    { ...swatch, hotkey: 'a' },
    { ...swatch, color: 'not a color' },
    { ...swatch, type: 'action' as const },
  ]) {
    doc.buttons[0] = replacement;
    expect(resolveRecordingLayout(doc).metrics?.has('plot')).toBe(false);
  }
  doc.buttons[0] = { ...swatch };
  doc.buttons.push({ ...swatch, id: 'other' });
  expect(resolveRecordingLayout(doc).metrics?.has('plot')).toBe(false);
});
it('replays each linked count using its own document despite repeated scene IDs', () => {
  const options = [sample(6, 8, 0), sample(1, 4, 40), sample(1, 2, 90, false)];
  const before = JSON.stringify(options);
  const preview = vi.fn();
  const scripted = resolveRecordingLayout(chartDoc(wins));
  render(
    <CombinedChart options={options} scripted={scripted} preview={preview} />,
  );
  expect(screen.getByText(/全タイムライン合計 · Won 8件/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Match 40 · 1 · Won/ }));
  expect(preview).toHaveBeenCalledWith(1, [
    expect.objectContaining({ id: '0', startTime: 40 }),
  ]);
  fireEvent.click(screen.getByRole('button', { name: /Match 90 · 1 · Won/ }));
  expect(preview).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(options)).toBe(before);
  options[2].t.document.instances[1].id = '0';
  expect(aggregateChart(scripted, 'plot', options)).toBeUndefined();
});
it('uses aggregate raw durations for percentage plots, preserving unlinked sections', () => {
  const plot = [
    '$a=LENGTH INSTANCES AND "Won" WHERE ROW="Set"',
    '$b=LENGTH INSTANCES AND "Won" WHERE ROW="Other"',
    '$d=$a+$b',
    '$x=$a/$d*100',
    '$i=ROUND($x,1)',
    '$y=$b/$d*100',
    '$j=ROUND($y,1)',
    'CHART($i,"A",COLOR (0,0,100))',
    'CHART($j,"B",COLOR (0,100,0))',
  ].join('\n');
  const model = resolveRecordingLayout(chartDoc(plot));
  const options = [sample(8, 8, 0), sample(4, 4, 40)];
  for (const [i, option] of options.entries())
    option.t.document.instances.slice(i ? 1 : 6).forEach((x) => {
      x.actionName = 'Other';
    });
  const result = aggregateChart(model, 'plot', options);
  expect(result?.value.display).toBe('A 58.3% / B 41.7%');
  expect(result?.clips(1, 1)).toBeUndefined();
  const match = resolveRecordingLayout(chartDoc(plot.replaceAll(' AND "Won"', '')));
  options[1].t.document.instances[0].labels = [];
  expect(aggregateChart(match, 'plot', options)?.value.display).toBe('A 58.3% / B 41.7%');
  expect(aggregateChart(model, 'plot', options)?.value.display).toBe('A 54.5% / B 45.5%');
  for (const x of options[1].t.document.instances) x.actionName = 'Other';
  expect(aggregateChart(model, 'plot', options)).toBeUndefined();
});

it('rejects a time, scene ID or package identity that normalization could conceal', () => {
  const model = resolveRecordingLayout(chartDoc(wins));
  const a = sample(1, 2, 0);
  const b = sample(2, 2, 20);
  for (const invalid of [
    { ...a, t: b.t },
    sample(1, 2, NaN),
    (() => {
      const x = sample(1, 2, 0);
      x.t.document.instances[0].id = ' ';
      return x;
    })(),
  ]) {
    expect(aggregateChart(model, 'plot', [b, invalid])).toBeUndefined();
    expect(poolRates([b, invalid], card)).toBeUndefined();
  }
});

it('never pools row positions across unrelated documents, even with the same order', () => {
  const view = resolveRecordingLayout(chartDoc(wins.replace('"Set"', '3')));
  expect(view.metrics?.get('plot')?.chart?.length).toBe(1);
  const options = [sample(1, 2, 0), sample(1, 2, 20)];
  for (const { t } of options)
    t.document.rows = [{ id: 'row', name: 'Set', color: '#112233' }];
  expect(aggregateChart(view, 'plot', options)).toBeUndefined();
});

it('counts a timeline once across camera angles and plays the correct match for each population', () => {
  const options = [sample(2, 4, 0), sample(1, 4, 40)];
  const lost = { group: 'Result', name: 'Lost' };
  for (const { pkg, t } of options) {
    pkg.angles.push({
      name: 'Wide',
      clips: [{ id: 'wide', source: 'wide.mp4', timelineStartSeconds: 0 }],
      offsetSeconds: 0,
    });
    t.document.instances.forEach((item) => {
      if (!item.labels?.length) item.labels = [lost];
    });
  }
  options[0].t.document.instances[3].labels = [{ group: 'Result', name: 'Unknown' }];
  const before = JSON.stringify(options);
  for (const population of ['outcomes', 'row'] as const) {
    const definition = { ...card.definition, population, eligible: [hit, lost] };
    const preview = vi.fn();
    const { unmount } = render(
      <ReportPool cards={[{ ...card, definition }]} options={options} preview={preview} />,
    );
    expect(screen.getByText(population === 'outcomes'
      ? /全タイムライン合計 3\/7 · 42.9%/
      : /全タイムライン合計 3\/8 · 37.5%/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Match 40 · 1\/4 の場面/ }));
    expect(preview).toHaveBeenCalledWith(1, [expect.objectContaining({ id: '0', startTime: 40 })]);
    fireEvent.click(screen.getByRole('button', { name: /Match 0 の分母/ }));
    expect(preview.mock.calls[1][1]).toHaveLength(population === 'outcomes' ? 3 : 4);
    unmount();
  }
  expect(JSON.stringify(options)).toBe(before);
});

it('reviews one won scrum through both the whole Matrix row and the known-outcomes Report', () => {
  const option = sample(1, 3, 12);
  const lost = { group: 'Result', name: 'Lost' };
  const definition = {
    row: 'Scrum', population: 'outcomes' as const, success: [hit], eligible: [hit, lost],
  };
  option.t.document.instances.forEach((item) => { item.actionName = definition.row; });
  option.t.document.instances[1].labels = [lost];
  option.t.document.instances[2].labels = [{ group: 'Result', name: 'Unknown' }];
  option.pkg.angles.push({
    name: 'Wide', offsetSeconds: 0.5,
    clips: [{ id: 'wide', source: 'wide.mp4', timelineStartSeconds: 10 }],
  });
  const before = JSON.stringify(option);
  const source = scopedScenes(option)!;
  const { matrix, rowHeaders, columnHeaders, rowParentSpans } = buildHierarchicalMatrix(
    source, { type: 'action' }, { type: 'group', value: 'Result' },
  );
  const matrixPlay = vi.fn<(items: TimelineData[]) => void>();
  const reportPlay = vi.fn<(index: number, items: TimelineData[]) => void>();
  render(
    <>
      <Table><TableBody>
        <MatrixBodyRow rowIndex={0} rowHeader={rowHeaders[0]} rowHeaders={rowHeaders}
          rowParentSpans={rowParentSpans} columnHeaders={columnHeaders} rowCells={matrix[0]}
          onDrilldown={vi.fn()} onReviewInstances={matrixPlay} />
      </TableBody></Table>
      <ReportPool cards={[{ ...card, definition }]} options={[option]} preview={reportPlay} />
    </>,
  );
  expect(screen.getByText(/全タイムライン合計 1\/2 · 50%/)).toBeTruthy();
  fireEvent.doubleClick(screen.getByRole('button', { name: /Scrum、行の映像を再生/ }));
  expect(matrixPlay.mock.calls[0][0].map(item => item.id).sort()).toEqual(['0','1','2']);
  fireEvent.doubleClick(screen.getByRole('button', { name: /Scrum × .*Won、1件を再生/ }));
  fireEvent.click(screen.getByRole('button', { name: /Match 12 · 1\/2 の場面/ }));
  const cell = matrixPlay.mock.calls[1][0];
  const [document, numerator] = reportPlay.mock.calls[0];
  expect(document).toBe(0);
  expect(cell).toEqual([expect.objectContaining({id:'0',startTime:12,endTime:13})]);
  expect(numerator).toEqual(cell);
  const sources = option.pkg.angles.map(angle => {
    const actual = resolveMediaTime(angle, cell[0].startTime);
    const span = reportSpan(angle, numerator[0].startTime, numerator[0].endTime);
    expect(span).toEqual({
      source: actual?.clip.source, sourceTime: actual?.sourceTime,
      start: cell[0].startTime, end: cell[0].endTime,
    });
    return [span?.source, span?.sourceTime];
  });
  expect(sources).toEqual([['movie.mp4',12],['wide.mp4',2.5]]);
  expect(JSON.stringify(option)).toBe(before);
});

it.each(['heatMap','stackedColumn','stackedBar'] as const)('partitions pooled %s cells by exact timeline and drops stale playback choices',style=>{
 const options=[sample(2,2,0),sample(1,2,40),sample(1,1,90,false)];
 for(const {t} of options){
  const first=t.document.instances[0];
  first.labels=[hit,{group:'X',name:'100'},{group:'Y',name:'0'}];
 }
 const other=options[0].t.document.instances[1];
 other.labels=[hit,{group:'X',name:'0'},{group:'X',name:'100'},{group:'Y',name:'0'}];
 const doc=chartDoc(wins);
 doc.buttons[1].reportChartView=style==='heatMap'?{
    style,labels:'both',xAxis:'X',yAxis:'Y',grid:{columns:2,rows:2,origin:'bottomRight',xMax:100,yMax:68}
 }:{style,labels:'both',categoryGroup:'X'};
 const view=resolveRecordingLayout(doc);
 const preview=vi.fn();
 const before=JSON.stringify(options);
 const draw=(sources:typeof options)=><CombinedChart options={sources} scripted={view} preview={preview}/>;
 const {rerender}=render(draw(options));
 expect(screen.getByText(/除外 1件/)).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:style==='heatMap'?/Won · .*50, 100.*0, 34.*3件の参照先を選択/:/Won の参照先を選択/}));
 expect(preview).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:/Match 40 · 1件を再生/}));
 fireEvent.click(screen.getByRole('button',{name:/Match 90 · 1件を再生/}));
 expect(preview).toHaveBeenCalledTimes(1);
 expect(preview).toHaveBeenCalledWith(1,[expect.objectContaining({id:'0',startTime:40,endTime:41})]);
 expect(JSON.stringify(options)).toBe(before);
 rerender(draw([...options].reverse()));
 expect(screen.queryByRole('group',{name:'セルの参照先'})).toBeNull();
});

it('limits playback per source without locking out a smaller match in the same cell', () => {
  const options = [sample(20001, 20001, 0), sample(1, 1, 40)];
  const doc = chartDoc(wins);
  doc.buttons[1].reportChartView = {style:'stackedBar',labels:'value',categoryGroup:'Result'};
  const preview = vi.fn();
  render(<CombinedChart options={options} scripted={resolveRecordingLayout(doc)} preview={preview}/>);
  fireEvent.click(screen.getByRole('button',{name:/Won の参照先を選択/}));
  fireEvent.click(screen.getByRole('button',{name:/Match 0 · 20001件を再生/}));
  expect(preview).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:/Match 40 · 1件を再生/}));
  expect(preview).toHaveBeenCalledWith(1,[expect.objectContaining({id:'0',startTime:40})]);
});

it('pools duration operands before rounding and keeps evidence in the requested source order',()=>{
  const model=resolveRecordingLayout(chartDoc([
    '$a=LENGTH INSTANCES WHERE ROW="Set"',
    '$b=LENGTH INSTANCES WHERE ROW="Other"',
    '$d=$a+$b',
    '$x=$a/$d*100',
    '$i=ROUND($x,1)',
    'SHOW $i+"%"',
  ].join('\n')));
  const options=[sample(1,8,0),sample(1,4,40)];
  for (const [i, option] of options.entries())
    option.t.document.instances.slice(i ? 1 : 6).forEach((x) => {
      x.actionName = 'Other';
    });
  const metric=pooledMeasurement(model,'plot',options);
  expect(metric?.value.display).toBe('58.3%');
  const playAll=vi.fn();
  const panel = (sources: typeof options) => <PooledMetric options={sources} scripted={model} playAll={playAll} />;
  const {rerender}=render(panel(options));
  expect(screen.getByText('Match 0 · 75%')).toBeTruthy();
  expect(screen.getByText('Match 40 · 25%')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Match 40 の指標の入力1を再生'}));
  expect(playAll).toHaveBeenCalledWith([[],[expect.objectContaining({id:'0',startTime:40})]]);
  const parts=options.map((_,i)=>metric!.evidence(i,0)!);
  const reel=reportReel(options,parts);
  expect(reel?.map(({source,scenes})=>[source.title, scenes.length, scenes[0].id, scenes[0].startTime]))
    .toEqual([['Match 0',6,'0',0],['Match 40',1,'0',40]]);
  expect(reportReel(options,[parts[1],parts[0]])).toBeUndefined();
  expect(reportReel(options,[parts[0]])).toBeUndefined();
  expect(reportReel(options,[parts[0],parts[1].concat(parts[1])])).toBeUndefined();
  options[1].pkg.angles=[];
  rerender(panel([...options]));
  expect(screen.getByRole('button',{name:'Match 40 の指標の入力1を再生'}).hasAttribute('disabled')).toBe(true);
  expect(reportReel(options,parts)).toBeUndefined();
  expect(reportReel(options,[parts[0],[]])?.length).toBe(1);
  expect(pooledMeasurement(model,'plot',options)?.value.display).toBe('58.3%');
  options[1].t.document.instances.forEach(x=>x.actionName='Other');
  expect(pooledMeasurement(model,'plot',options)).toBeUndefined();
});

it('activates the exact linked series across the newly selected sources only',()=>{
 const a=sample(1,3,0), b=sample(1,2,5), c=sample(2,2,20);
 const scripted=resolveRecordingLayout(chartDoc(wins));
 const playAll=vi.fn<(groups:TimelineData[][])=>void>(),preview=vi.fn();
 const chart=(options: ReturnType<typeof sample>[])=> <CombinedChart {...{options,scripted,preview,playAll}}/>;
 const {rerender}=render(chart([a,b,c]));
 rerender(chart([b,c]));
 fireEvent.click(screen.getByRole('button',{name:'Won の場面を再生'}));
 const groups=playAll.mock.calls[0][0];
 expect(groups.map(group=>group.map(item=>item.startTime))).toEqual([[5],[20,21]]);
 expect(preview).not.toHaveBeenCalled();
});

it('applies a time relationship per timeline, preserving the original clips and rejecting missing operands', () => {
  const formula = [
    '$pair = OVERLAP (instances where row = "Set", instances where row = "Phase")',
    'show $pair where row = "Set"',
    '$n = count $pair where row = "Set"',
    'show $n',
  ].join('\n');
  const view = resolveRecordingLayout(chartDoc(formula));
  const a = sample(0, 2, 0), b = sample(0, 2, 0);
  const [first, second] = [a,b].map(({t}) => t.document.instances[1]);
  Object.assign(first, {actionName:'Phase',startTime:0.3,endTime:0.6});
  Object.assign(second, {actionName:'Phase',startTime:1.1});
  const playAll = vi.fn();
  const { rerender } = render(<PooledSelections options={[a,b]} scripted={view} playAll={playAll} />);
  fireEvent.click(screen.getByRole('button',{name:'抽出した場面を連続再生'}));
  expect(playAll).toHaveBeenCalledWith([[expect.objectContaining({id:'0',startTime:0,endTime:1})],[]]);
  const unique = resolveRecordingLayout(chartDoc(formula.replace('OVERLAP','UNIQUE')));
  rerender(<PooledSelections options={[a,b]} scripted={unique} playAll={playAll} />);
  fireEvent.click(screen.getByRole('button',{name:'抽出した場面を連続再生'}));
  expect(playAll).toHaveBeenLastCalledWith([[],[expect.objectContaining({id:'0',startTime:0,endTime:1})]]);
  rerender(<PooledSelections options={[a,sample(0,1,0)]} scripted={unique} playAll={playAll} />);
  expect(screen.getByText(/合算できません/)).toBeTruthy();
  expect(screen.queryByRole('button',{name:'抽出した場面を連続再生'})).toBeNull();
});

it('shows ordinal lengths separately and refuses to flatten a tied selection', () => {
  const view = resolveRecordingLayout(chartDoc('$s = LENGTH INSTANCE[-1]\nSHOW $s'));
  const a = sample(0, 2, 0), b = sample(0, 2, 10);
  b.t.document.instances[1].endTime = 15;
  const playAll = vi.fn();
  const { rerender } = render(<PooledSelections options={[a,b]} scripted={view} playAll={playAll} />);
  expect(screen.getByText('Match 0 · 1 秒')).toBeTruthy();
  expect(screen.getByText('Match 10 · 4 秒')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'抽出した場面を連続再生'}));
  expect(playAll).toHaveBeenCalledWith([[expect.objectContaining({id:'1',startTime:1})],[expect.objectContaining({id:'1',startTime:11})]]);
  fireEvent.click(screen.getByRole('button',{name:'Match 10 の抽出結果 1件を再生'}));
  expect(playAll).toHaveBeenLastCalledWith([[],[expect.objectContaining({id:'1',startTime:11})]]);
  b.t.document.instances[1].startTime = 10;
  rerender(<PooledSelections options={[a,b]} scripted={view} playAll={playAll} />);
  expect(screen.getByText(/合算できません/)).toBeTruthy();
});

it('binds FROM within every selected game, retaining empty slots and rejecting partial scope', () => {
  const script = 'SHOW COUNT "Result":"Won" FROM "Match" WHERE ROW = "Set"';
  const view = resolveRecordingLayout(chartDoc(script));
  const a = sample(1,2,0), b = sample(1,2,7), other = sample(2,2,2);
  other.t.name = 'Other';
  a.pkg.timelines.unshift(other.t);
  const extra = {...other,pkg:{...a.pkg}};
  const playAll = vi.fn();
  const renderPool = (options: typeof a[], scripted = view) =>
    <PooledSelections options={options} scripted={scripted} playAll={playAll} />;
  const {rerender} = render(renderPool([extra,a,b]));
  expect(screen.getByText('根拠となる場面 2件')).toBeTruthy();
  fireEvent.click(screen.getByText('抽出した場面を連続再生'));
  expect(playAll).toHaveBeenCalledWith([[],[expect.objectContaining({id:'0',startTime:0})],
    [expect.objectContaining({id:'0',startTime:7})]]);
  for (const options of [[extra,b],[a,a],[extra,a,{...b,t:a.t}]]) {
    rerender(renderPool(options));
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  }
  const all = resolveRecordingLayout(chartDoc(script.replace('FROM "Match"', 'FROM ALL TIMELINES')));
  rerender(renderPool([a,b],all));
  expect(screen.getByRole('alert')).toBeTruthy();
  rerender(renderPool([extra,a,b],all));
  expect(screen.getByText('根拠となる場面 4件')).toBeTruthy();
  other.t.name = 'Match';
  rerender(renderPool([a,b]));
  expect(screen.getByRole('alert')).toBeTruthy();
  for(const guard of ['OPEN','NOT OPEN']) {
    rerender(renderPool([a,b], resolveRecordingLayout(chartDoc('IF ("X" '+guard+', '+script+')'))));
    expect(screen.queryByRole('group')).toBeNull();
  }
});

it('never plays a partial intersection and distinguishes a missing movie from an invalid count', () => {
  const view = resolveRecordingLayout(chartDoc('SHOW COUNT "Result":"Won" AND "Phase":"One" FROM ALL TIMELINES WHERE ROW = "Set"'));
  const a = sample(1,1,0,false);
  const item = a.t.document.instances[0];
  const phase = {group:'Phase',name:'One'};
  item.labels = [hit,phase,phase];
  const playAll = vi.fn();
  const renderPool = () => <PooledSelections options={[a]} scripted={view} playAll={playAll} />;
  const {rerender} = render(renderPool());
  expect(screen.getByRole('alert')).toBeTruthy();
  item.labels = [hit,phase];
  rerender(renderPool());
  expect(screen.getByText('根拠となる場面 1件')).toBeTruthy();
  expect(screen.getByText('集計のみ').hasAttribute('disabled')).toBe(true);
  fireEvent.click(screen.getByText('抽出した場面を連続再生'));
  expect(playAll).not.toHaveBeenCalled();
});
