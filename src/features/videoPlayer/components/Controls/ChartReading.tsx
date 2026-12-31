import { ChartPlot, chartScale } from './ChartPlot';
import type { ReportChartView } from '../../../../types/settings/reportChartView';
import React from 'react';
import type { ReportMetric } from '../../../../shared/codeWindowScript/reportMetric';

/** Compact series legend, independent of the archive's undocumented shape
 * and coordinate system. No IPC-provided titles, paint or commands. */
export function ChartReading({
  program,
  values,
  view,
  fallback,
}: {
  program?: ReportMetric;
  values?: readonly number[];
  view?: ReportChartView;
  fallback?: string;
}) {
  if (program?.textSuffix !== undefined) {
    if (fallback === undefined) return '未接続';
    if (!/^(?:0|[1-9]\d{0,15})$/.test(fallback) || !Number.isSafeInteger(Number(fallback)))
      return '算出不可';
    return fallback + program.textSuffix;
  }
  const series = program?.chart;
  if (!program || !series || !values) return fallback ?? '未接続';
  if (series.length !== values.length) return '算出不可';
  const parts = series.map(({ name, index, fill }, i) => {
    const percent = program.operations[index].unit === 'percent';
    const n = values[i];
    if (
      !Number.isFinite(n) ||
      n < 0 ||
      (percent ? n > 100 : !Number.isSafeInteger(n))
    )
      return;
    return { fill, name, value: n, display: n + (percent ? '%' : '件') };
  });
  if (!parts.length || !parts.every((p) => !!p)) return '算出不可';
  const plot = chartScale(parts, view);
  const describe = (p: (typeof plot.points)[number]) =>
    p.name + ' ' + plot.label(p);
  const text = parts.map(describe).join(' / ');
  return (
    <span aria-label={'系列 · ' + text} title={text}>
      {view && !view.categoryGroup && <ChartPlot plot={plot} compact />}
      {parts.map(
        (p, i) =>
          p && (
            <React.Fragment key={i}>
              {i > 0 && ' / '}
              <span aria-hidden="true" style={{ color: p.fill }}>
                ■{' '}
              </span>
              {describe(p)}
            </React.Fragment>
          ),
      )}
    </span>
  );
}
