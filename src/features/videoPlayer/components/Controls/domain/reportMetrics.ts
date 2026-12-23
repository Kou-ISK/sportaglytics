import { rowPositions, type RowList } from './instanceCounts';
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

/** Measurements only use the selected timeline snapshot. Each operand
 * keeps its own evidence even where two sets of instances overlap. */
export function collectReportMetrics(
  scripted: ReturnType<typeof resolveRecordingLayout>,
  timeline: readonly TimelineData[],
  liveOnly = false,
  timelineRows?: RowList,
): ReportMetricResult[] {
  const programs = new Map(liveOnly ? undefined : scripted.metrics);
  for (const [id, status] of scripted.statuses) {
    if (
      status.status === 'resolved' &&
      status.effects.durationMetric &&
      !scripted.unavailable.has(id)
    )
      programs.set(id, status.effects.durationMetric);
  }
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
  }: Measurement): { count: number; seconds: number } => {
    const durationLabel =
      unit === 'seconds' && !instanceDuration ? query.labels?.left : undefined;
    const key =
      (durationLabel ? 'label-duration:' : '') + JSON.stringify(query);
    const previous = cache.get(key);
    if (previous) return previous;
    const items =
      query.kind === 'all' || query.exclude
        ? timeline
        : (rows.get(query.row) ?? []);
    let count = 0;
    let seconds = 0;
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
        seconds = NaN;
        continue;
      }
      const span = item.endTime - item.startTime;
      seconds += span >= 0 ? span : NaN;
    }
    const result = { count, seconds };
    cache.set(key, result);
    return result;
  };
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
      if (!program.chart && seen.has(key)) continue;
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
        ...(op.query.rowPosition && {
          rowPosition: op.query.rowPosition,
          rowOrder,
        }),
        ...(op.query.group ? { group: op.query.group } : {}),
        seconds: Number.isFinite(seconds) ? seconds : undefined,
      });
    }
    const result = evaluateMetric(program, (term) => totals(term)[term.unit]);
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
