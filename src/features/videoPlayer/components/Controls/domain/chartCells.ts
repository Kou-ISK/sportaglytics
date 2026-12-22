import type { TimelineData } from '../../../../../types/timeline/core';
import type { ReportChartView } from '../../../../../types/settings/reportChartView';
import { matchesCount, type CountResult } from './instanceCounts';

/** Local categorical axes. Never infer coordinates from label text, order or
 * duplicates. Keep one shared reference per matching scene for exact replay. */
export function chartCells(
  timeline: readonly TimelineData[],
  series: CountResult[],
  view: ReportChartView,
) {
  const heat = view.style === 'heatMap';
  const xGroup = heat ? view.xAxis : view.categoryGroup;
  const yGroup = heat ? view.yAxis : undefined;
  if (!xGroup || (heat && (!yGroup || yGroup === xGroup))) return;
  const columns = new Set<string>(),
    rows = new Set<string>();
  const cells = new Map<string, TimelineData[]>();
  const key = (i: number, x: string, y: string) => JSON.stringify([i, x, y]);
  const omitted = series.map(() => 0);
  const seen = new Set<string>();
  for (const scene of timeline) {
    if (!scene.id || seen.has(scene.id)) return;
    seen.add(scene.id);
    const xs = new Set<string>(),
      ys = new Set<string>();
    for (const label of scene.labels ?? []) {
      if (!label.name.trim()) continue;
      if (label.group === xGroup) xs.add(label.name);
      if (yGroup && label.group === yGroup) ys.add(label.name);
    }
    const [x] = xs,
      [y = ''] = ys;
    for (const [i, input] of series.entries()) {
      if (!matchesCount(scene, input)) continue;
      if (xs.size !== 1 || (heat && ys.size !== 1)) {
        omitted[i]++;
        continue;
      }
      columns.add(x);
      rows.add(y);
      if (
        columns.size > 32 ||
        rows.size > 32 ||
        columns.size * rows.size * series.length > 1024
      )
        return;
      const id = key(i, x, y);
      const list = cells.get(id);
      if (list) list.push(scene);
      else cells.set(id, [scene]);
    }
  }
  const sorted = (values: Set<string>) =>
    Array.from(values).sort((a, b) =>
      a.localeCompare(b, 'ja', { numeric: true }),
    );
  return {
    columns: sorted(columns),
    rows: sorted(rows),
    omitted,
    read: (i: number, x: string, y = '') => cells.get(key(i, x, y)) ?? [],
  };
}
