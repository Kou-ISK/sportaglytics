import { evaluateMetric } from '../../../../../shared/codeWindowScript/metricValue';
import type { Measurement } from '../../../../../shared/codeWindowScript/reportMetric';
import { combine } from '../../../../../shared/codeWindowScript/reportNumbers';
import type { ReportPackage } from '../../../../../types/ipc/reportPackage';
import { normalizeTimelineData } from '../../../../../utils/scTimelineConverter';
import type { TimelineData } from '../../../../../types/timeline/core';
import { collectReportMetrics, type ReportMetricResult } from './reportMetrics';
import { matchesCount } from './instanceCounts';
import type { resolveRecordingLayout } from './nativeRecordingEdges';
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
export function aggregateChart(
  scripted: Projection,
  id: string,
  options: readonly ChartSource[],
) {
  const program = scripted.metrics?.get(id);
  const button = scripted.layout?.buttons.find((b) => b.id === id);
  if (!program?.chart?.length || !button || !options.length || !scripted.layout)
    return;
  const view = button.reportChartView;
  if (view?.categoryGroup || view?.style === 'heatMap') return;
  const terms = program.operations.filter(
    (op): op is Measurement => op.kind === 'measure',
  );
  if (
    terms.length !== program.chart.length ||
    terms.some((op) => op.statistic || op.query.rowPosition)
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
      inputs: result.inputs,
      media: !!pkg.angles.length,
      items,
    });
  }
  const value = evaluateMetric(program, (term) => totals.get(term));
  const clips = (index: number, series: number) => {
    const source = sources[index];
    const input = source?.inputs[series];
    if (!input || !source.media || !program.chart?.[series]?.linked) return;
    const selected = source.items.filter((item) => matchesCount(item, input));
    if (selected.length === input.count) return selected;
  };
  return {
    value,
    view,
    sources,
    clips,
    linked: program.chart.map((p) => !!p.linked),
  };
}
