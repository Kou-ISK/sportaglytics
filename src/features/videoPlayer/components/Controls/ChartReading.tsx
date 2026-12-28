import React from 'react';
import type { ReportMetric } from '../../../../shared/codeWindowScript/reportMetric';

/** Compact series legend, independent of the archive's undocumented shape
 * and coordinate system. No IPC-provided titles, paint or commands. */
export function ChartReading({
  program,
  values,
  fallback,
}: {
  program?: ReportMetric;
  values?: readonly number[];
  fallback?: string;
}) {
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
    return { fill, text: name + ' ' + n + (percent ? '%' : '件') };
  });
  if (parts.some((p) => !p)) return '算出不可';
  const text = parts.map((p) => p?.text).join(' / ');
  return (
    <span aria-label={'系列 · ' + text} title={text}>
      {parts.map(
        (p, i) =>
          p && (
            <React.Fragment key={i}>
              {i > 0 && ' / '}
              <span aria-hidden="true" style={{ color: p.fill }}>
                ■{' '}
              </span>
              {p.text}
            </React.Fragment>
          ),
      )}
    </span>
  );
}
