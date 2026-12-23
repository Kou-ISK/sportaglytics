import { sameGrid, validGrid, type CoordinateGrid } from './coordinateGrid';
/** Local, visual-only overrides. Never interpret archive types or script roles here. */
export const chartStyles = [
  'bar',
  'column',
  'stackedBar',
  'stackedColumn',
  'pie',
  'donut',
  'heatMap',
] as const;
export const chartLabels = ['value', 'share', 'both'] as const;
export type ReportChartView = {
  style: (typeof chartStyles)[number];
  labels: (typeof chartLabels)[number];
  /** Exact label group names for heat maps, captions for stacked charts. */
  xAxis?: string;
  yAxis?: string;
  categoryGroup?: string;
  grid?: CoordinateGrid;
};
export function stacked(style: ReportChartView['style']) {
  return style === 'stackedBar' || style === 'stackedColumn';
}
export function sameChartView(a?: ReportChartView, b?: ReportChartView) {
  return (
    a?.style === b?.style &&
    a?.labels === b?.labels &&
    a?.xAxis === b?.xAxis &&
    a?.yAxis === b?.yAxis &&
    a?.categoryGroup === b?.categoryGroup &&
    sameGrid(a?.grid, b?.grid)
  );
}
export function isReportChartView(value: unknown): value is ReportChartView {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !('style' in value) ||
    !('labels' in value) ||
    !chartStyles.some((s) => s === value.style) ||
    !chartLabels.some((l) => l === value.labels)
  )
    return false;
  const view = value as ReportChartView;
  const heat = view.style === 'heatMap';
  if (heat && (!view.xAxis || !view.yAxis || view.xAxis === view.yAxis))
    return false;
  return Object.entries(value).every(
    ([key, field]) =>
      key === 'style' ||
      key === 'labels' ||
      (key === 'grid' && heat && !!view.grid && validGrid(view.grid)) ||
      (typeof field === 'string' &&
        field.length <= 128 &&
        !!field.trim() &&
        (key === 'categoryGroup'
          ? stacked(view.style)
          : (key === 'xAxis' || key === 'yAxis') &&
            (heat || stacked(view.style)))),
  );
}
