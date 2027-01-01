import { numericReading } from '../../../../../shared/codeWindowScript/reportSlice';
import { collectReportSlices } from './reportSlices';
import { measureLabels } from './measureLabels';
import { durationSum } from './temporalResults';
import { simultaneousSeconds, validInterval } from './temporalResults';
import { rowPositions, type RowList } from './instanceCounts';
import { isMetricOutput } from '../../../../../types/ipc/codingPanelWindow';
import type { ButtonCount } from '../../../../../types/ipc/codingPanelWindow';
import type { TimelineData } from '../../../../../types/timeline/core';
import {
  evaluateMetric,
  type MetricValue,
} from '../../../../../shared/codeWindowScript/metricValue';
import type { Measurement } from '../../../../../shared/codeWindowScript/reportMetric';
import { matchesCount, type CountResult } from './instanceCounts';
import type { resolveRecordingLayout } from './nativeRecordingEdges';

type Input = CountResult & { seconds?: number };
export type ReportMetricResult = MetricValue & {
  buttonId: string;
  name: string;
  inputs: Input[];
  linkedSeries?: boolean[];
  chartView?: import('../../../../../types/settings/reportChartView').ReportChartView;
};

export function reportPrograms(
  scripted: ReturnType<typeof resolveRecordingLayout>,
  liveOnly = false,
): ReadonlyMap<string, import('../../../../../shared/codeWindowScript/reportMetric').ReportMetric> {
  const programs = new Map(liveOnly ? undefined : scripted.metrics);
  if (!liveOnly)
    for (const [id, program] of scripted.percentage?.metrics ?? [])
      programs.set(id, program);
  for (const [id, status] of scripted.statuses) {
    if (
      status.status === 'resolved' &&
      status.effects.durationMetric &&
      !scripted.unavailable.has(id)
    )
      programs.set(id, status.effects.durationMetric);
  }
  return programs;
}

/** Measurements only use the selected timeline snapshot. Each operand
 * keeps its own evidence even where two sets of instances overlap. */
export function collectReportMetrics(
  scripted: ReturnType<typeof resolveRecordingLayout>,
  timeline: readonly TimelineData[],
  liveOnly = false,
  timelineRows?: RowList,
  evidenceMode: 'distinct' | 'per-operand' = 'distinct',
): ReportMetricResult[] {
  const programs = reportPrograms(scripted, liveOnly);
  if (!programs.size) return [];
  const rowOrder = rowPositions(timelineRows);
  const rows = new Map<string, TimelineData[]>();
  for (const item of timeline) {
    const group = rows.get(item.actionName);
    if (group) group.push(item);
    else rows.set(item.actionName, [item]);
  }
  const cache = new Map<string, { count: number; seconds: number }>();
  const totals = ({
    query,
    unit,
    instanceDuration,
    statistic,
  }: Measurement): { count: number; seconds: number } => {
    const durationLabel =
      unit === 'seconds' && !instanceDuration && !statistic
        ? query.labels?.left
        : undefined;
    const key =
      (durationLabel ? 'label-duration:' : '') + JSON.stringify(query);
    const previous = cache.get(key);
    if (previous) return previous;
    const items =
      query.kind === 'all' || query.exclude
        ? timeline
        : (rows.get(query.row) ?? []);
    if (query.tally?.kind === 'intersection') {
      const measured = measureLabels(items, query.tally);
      const result = { count: measured.issue ? NaN : measured.count, seconds: NaN };
      cache.set(key, result);
      return result;
    }
    let count = 0;
    const duration = durationSum();
    const predicate = { ...query, rowOrder };
    for (const item of items) {
      if (!matchesCount(item, predicate)) continue;
      count++;
      // A label value can occur twice (including across groups). We
      // cannot infer per-occurrence durations from this timeline format.
      if (
        durationLabel &&
        item.labels?.filter((label) => label.name === durationLabel).length !==
          1
      ) {
        duration.add(NaN, NaN);
        continue;
      }
      duration.add(item.startTime, item.endTime);
    }
    const result = { count, seconds: duration.value() };
    cache.set(key, result);
    return result;
  };
  const stats = new Map<string, number>();
  function measure(term: Measurement): number {
    const { statistic, query } = term;
    if (!statistic) return totals(term)[term.unit];
    const key = statistic + JSON.stringify(query);
    const cached = stats.get(key);
    if (cached !== undefined) return cached;
    const selected =
      query.kind === 'row' ? (rows.get(query.row) ?? []) : timeline;
    const matching = selected.filter((item) => matchesCount(item, query));
    let result: number;
    if (!matching.every(validInterval)) result = NaN;
    else if (statistic === 'overlap') result = simultaneousSeconds(matching);
    else if (statistic === 'start')
      result = matching.reduce(
        (n, item) => Math.min(n, item.startTime),
        Infinity,
      );
    else result = matching.reduce((n, item) => Math.max(n, item.endTime), -1);
    stats.set(key, result);
    return result;
  }
  const results: ReportMetricResult[] = [];
  for (const button of scripted.layout?.buttons ?? []) {
    const program = programs.get(button.id);
    if (
      !program ||
      (!rowOrder &&
        program.operations.some(
          (op) => op.kind === 'measure' && op.query.rowPosition,
        ))
    )
      continue;
    const name =
      button.name.trim() || button.scriptIdentifier || '集計 ' + button.id;
    const inputs: Input[] = [];
    const seen = new Set<string>();
    for (const op of program.operations) {
      if (op.kind !== 'measure') continue;
      const key = JSON.stringify(op.query);
      if (evidenceMode === 'distinct' && !program.chart && seen.has(key)) continue;
      seen.add(key);
      const { count, seconds } = totals(op);
      const { row, exclude, times, labels } = op.query;
      inputs.push({
        buttonId: button.id,
        name,
        count,
        row,
        exclude,
        times,
        labels,
        ...(op.query.tally && { tally: op.query.tally }),
        ...(op.query.rowPosition && {
          rowPosition: op.query.rowPosition,
          rowOrder,
        }),
        ...(op.query.group ? { group: op.query.group } : {}),
        seconds:
          !op.statistic && Number.isFinite(seconds) ? seconds : undefined,
      });
    }
    // Do not render a partial chart or play clips if any series is ambiguous.
    if (inputs.some(input => !Number.isFinite(input.count))) continue;
    const result = evaluateMetric(program, measure);
    results.push({
      buttonId: button.id,
      name,
      inputs,
      ...result,
      ...(program.chart && button.reportChartView
        ? { chartView: button.reportChartView }
        : {}),
      ...(program.chart
        ? { linkedSeries: program.chart.map((point) => !!point.linked) }
        : {}),
    });
  }
  return results;
}

/** These displays belong to the recording Code. For the mirrored pair,
 * its own row can be either input. Never route the other row's clip count. */
export function liveDurationOutputs(
  scripted: ReturnType<typeof resolveRecordingLayout>,
  timeline: readonly TimelineData[],
): ButtonCount[] {
  return collectReportMetrics(scripted, timeline, true).flatMap((metric) => {
    const own = metric.inputs.find((input) => input.row === metric.name);
    return own
      ? [
          {
            buttonId: metric.buttonId,
            count: own.count,
            durationOutput: metric.display,
          },
        ]
      : [];
  });
}

// Re-evaluate the exact operand on the owner's current timeline. Rounding
// affects the caption only, never the source intervals or their identities.
export function durationMovie(
  scripted: ReturnType<typeof resolveRecordingLayout>,
  timeline: readonly TimelineData[],
  id: string,
): CountResult | undefined {
  const program = scripted.metrics?.get(id);
  if (program?.durationAction !== 'movie') return;
  const [metric] = collectReportMetrics({
    ...scripted, metrics:new Map([[id,program]]), percentage:undefined, statuses:new Map(),
  },timeline);
  if (!metric || metric.value === null || metric.inputs.length !== 1) return;
  const ids = new Set<string>();
  const filter = metric.inputs[0];
  for (const item of timeline) {
    if (!item.id || ids.has(item.id)) return;
    ids.add(item.id);
    if (matchesCount(item,filter) && (!validInterval(item) || item.endTime === item.startTime)) return;
  }
  return filter;
}

// Only evaluate display programs against the owner's current timeline.
// Do not expose the preview to @ references, commands or recording counts.
export function scalarPreviews(
  scripted: ReturnType<typeof resolveRecordingLayout>,
  timeline: readonly TimelineData[],
  timelineRows?: RowList,
): ButtonCount[] {
  const ids = scripted.metricDisplays;
  if (!ids?.size) return [];
  const metrics = new Map([...scripted.metrics ?? []].filter(([id]) => ids.has(id)));
  const slices = new Map([...scripted.slices ?? []].filter(([id, slice]) =>
    ids.has(id) && !metrics.has(id) && numericReading(slice)));
  const readings = collectReportSlices({ ...scripted, slices }, timeline, undefined, timelineRows).map(({ filter, display }) => ({
    buttonId: filter.buttonId, count: 0,
    metricOutput: isMetricOutput(display) ? display : '算出不可',
  }));
  // Only the integer travels to a detached canvas. Its local, fully
  // bound program supplies the suffix, even when the suffix is numeric.
  for (const [id, metric] of metrics)
    if (metric.textSuffix) metrics.set(id, { ...metric, textSuffix: '' });
  const computed: ButtonCount[] = collectReportMetrics(
    { ...scripted, metrics, percentage: undefined, statuses: new Map() },
    timeline, false, timelineRows,
  ).map(({ buttonId, display, points }) => points?.length ? {
    buttonId, count: 0, chartValues: points.map(p => p.value),
  } : ({
    buttonId, count: 0,
    metricOutput: isMetricOutput(display) ? display : '算出不可',
  }));
  return computed.concat(readings);
}

// Inactive percent outputs are local canvas display data. Do not append
// them to ButtonCount signals sent to other recording windows.
export function percentagePreviews(
  scripted: ReturnType<typeof resolveRecordingLayout>,
  timeline: readonly TimelineData[],
): ButtonCount[] {
  const bar = scripted.percentage;
  if (!bar?.metrics.size) return [];
  const values = new Map<string, number>();
  const previews: ButtonCount[] = [];
  const outputs = collectReportMetrics(
    { ...scripted, metrics: new Map(), statuses: new Map() },
    timeline,
  );
  for (const { buttonId, display, value } of outputs) {
    if (bar.displays.has(buttonId)) {
      if (value !== null && Number.isFinite(value) && value >= 0 && value <= 100)
        previews.push({buttonId,count:0,possessionReading:value});
      continue;
    }
    if (value !== null) values.set(buttonId, value);
    previews.push({ buttonId, count: 0, durationOutput: display });
  }
  for (const [buttonId, cell] of bar.cells) {
    const value = values.get(cell.input);
    if (value !== undefined)
      previews.push({
        buttonId,
        count: 0,
        outputColor: cell.threshold <= value ? cell.on : cell.off,
      });
  }
  return previews;
}
