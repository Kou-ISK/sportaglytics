/** Local, visual-only overrides. Never interpret archive types or script roles here. */
export const chartStyles = [
  'bar',
  'column',
  'stackedBar',
  'stackedColumn',
  'pie',
  'donut',
] as const;
export const chartLabels = ['value', 'share', 'both'] as const;
export type ReportChartView = {
  style: (typeof chartStyles)[number];
  labels: (typeof chartLabels)[number];
};

export function isReportChartView(value: unknown): value is ReportChartView {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === 2 &&
    'style' in value &&
    'labels' in value &&
    chartStyles.some((s) => s === value.style) &&
    chartLabels.some((l) => l === value.labels)
  );
}
