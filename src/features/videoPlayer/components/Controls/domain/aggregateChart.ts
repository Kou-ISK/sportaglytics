import { evaluateMetric } from '../../../../../shared/codeWindowScript/metricValue';
import type { Measurement } from '../../../../../shared/codeWindowScript/reportMetric';
import { combine } from '../../../../../shared/codeWindowScript/reportNumbers';
import type { ReportPackage } from '../../../../../types/ipc/reportPackage';
import { normalizeTimelineData } from '../../../../../utils/scTimelineConverter';
import type { TimelineData } from '../../../../../types/timeline/core';
import {
  reportPrograms,
  collectReportMetrics,
  type ReportMetricResult,
} from './reportMetrics';
import { matchesCount } from './instanceCounts';
import type { resolveRecordingLayout } from './nativeRecordingEdges';
import { chartCells } from './chartCells';
import { validInterval } from './temporalResults';

export type ChartSource = {
  pkg: ReportPackage;
  t: ReportPackage['timelines'][number];
  title: string;
};

export function scopedScenes({
  pkg,
  t,
}: ChartSource): TimelineData[] | undefined {
  // Validate before normalization can supply an ID or default time.
  if (!pkg.timelines.includes(t)) return;
  const { instances } = t.document;
  if (
    instances.some(
      (item) =>
        typeof item.id !== 'string' || !item.id.trim() || !validInterval(item),
    ) ||
    new Set(instances.map((item) => item.id)).size !== instances.length
  )
    return;
  return instances.map((item) => normalizeTimelineData(item, 'preserve'));
}

type Projection = ReturnType<typeof resolveRecordingLayout>;

// Keep the same parser, selection predicates and metric interpreter as
// the single-document report. Only the input measurements are additive:
// evaluate percentages and rounding once, after summing raw operands.
function aggregateOperands(
  scripted: Projection,
  id: string,
  options: readonly ChartSource[],
) {
  const program = reportPrograms(scripted).get(id);
  const button = scripted.layout?.buttons.find((b) => b.id === id);
  if (!program || !button || !options.length || !scripted.layout) return;
  const view = program.chart ? button.reportChartView : undefined;
  const grouped = !!view?.categoryGroup || view?.style === 'heatMap';
  const terms = program.operations.filter(
    (op): op is Measurement => op.kind === 'measure',
  );
  if (
    !terms.length ||
    (program.chart && terms.length !== program.chart.length) ||
    terms.some(
      (op) =>
        op.statistic ||
        op.query.rowPosition ||
        (grouped &&
          (op.unit !== 'count' || op.query.tally?.kind === 'intersection')),
    )
  )
    return;
  const totals = new Map<Measurement, number>();
  const projection = {
    ...scripted,
    layout: { ...scripted.layout, buttons: [button] },
    metrics: new Map([[id, program]]),
    statuses: new Map(),
    percentage: undefined,
  };
  const sources: {
    title: string;
    display: string;
    inputs: ReportMetricResult['inputs'];
    media: boolean;
    items: TimelineData[];
  }[] = [];
  for (const { pkg, t, title } of options) {
    const items = scopedScenes({ pkg, t, title });
    if (!items) return;
    const [result] = collectReportMetrics(
      projection,
      items,
      false,
      t.document.rows,
      'per-operand',
    );
    if (
      !result ||
      result.buttonId !== id ||
      result.inputs.length !== terms.length
    )
      return;
    const names = new Set(t.document.rows.map((row) => row.name));
    for (const item of items) names.add(item.actionName);
    for (const [i, term] of terms.entries()) {
      const input = result.inputs[i];
      if (input.row !== undefined && !names.has(input.row)) return;
      const value = term.unit === 'seconds' ? input.seconds : input.count;
      if (value === undefined || !Number.isFinite(value)) return;
      totals.set(term, combine(totals.get(term) ?? 0, value, 'sum'));
    }
    sources.push({
      title,
      display: result.display,
      inputs: result.inputs,
      media: !!pkg.angles.length,
      items,
    });
  }
  const value = evaluateMetric(program, (term) => totals.get(term));
  const evidence = (index: number, series: number) => {
    const source = sources[index];
    const input = source?.inputs[series];
    if (!input) return;
    const selected = source.items.filter((item) => matchesCount(item, input));
    if (selected.length === input.count) return selected;
  };
  return { program, value, view, grouped, sources, evidence };
}

export function pooledMeasurement(
  scripted: Projection,
  id: string,
  options: readonly ChartSource[],
): ReturnType<typeof aggregateOperands> {
  const result = aggregateOperands(scripted, id, options);
  return result?.program.chart ? undefined : result;
}

export function aggregateChart(
  scripted: Projection,
  id: string,
  options: readonly ChartSource[],
) {
  const aggregate = aggregateOperands(scripted, id, options);
  if (!aggregate?.program.chart?.length) return;
  const { program, value, view, grouped, sources, evidence } = aggregate;
  const chart = aggregate.program.chart;
  // Render against one union of axes. The transient row keys below
  // never leave this calculation. Playback uses the original scene and
  // its exact source index, even if different packages use the same ID.
  const cells = grouped && view ? pooledCells(sources, view) : undefined;
  if (grouped && !cells) return;
  const clips = (index: number, series: number) => {
    if (grouped) return;
    const source = sources[index];
    const input = source?.inputs[series];
    if (!input || !source.media || !program.chart?.[series]?.linked) return;
    return evidence(index, series);
  };
  return {
    value,
    view,
    sources,
    cells,
    clips,
    linked: chart.map((p) => !!p.linked),
  };
}

function pooledCells(
  sources: {
    items: TimelineData[];
    inputs: ReportMetricResult['inputs'];
    media: boolean;
  }[],
  view: NonNullable<ReportMetricResult['chartView']>,
) {
  const origin = new Map<TimelineData, { index: number; item: TimelineData }>();
  const timeline = sources.flatMap(({ items }, index) =>
    items.map((item) => {
      const scoped = { ...item, id: String(origin.size) };
      origin.set(scoped, { index, item });
      return scoped;
    }),
  );
  const inputs = sources[0].inputs;
  const cells = chartCells(timeline, inputs, view);
  if (!cells) return;
  // Only allow grouping when each counted operand is a set of scenes
  // (not e.g. a sum of repeated labels).
  for (const i of inputs.keys()) {
    const total = sources.reduce((n, s) => n + s.inputs[i].count, 0);
    let covered = cells.omitted[i];
    for (const x of cells.columns)
      for (const y of cells.rows) covered += cells.read(i, x, y).length;
    if (covered !== total) return;
  }
  return {
    ...cells,
    token: Symbol(),
    partition(i: number, x: string, y?: string) {
      const groups: TimelineData[][] = sources.map(() => []);
      for (const scoped of cells.read(i, x, y)) {
        const ref = origin.get(scoped)!;
        groups[ref.index].push(ref.item);
      }
      return groups;
    },
  };
}
