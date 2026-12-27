import {
  axisEdges,
  validGrid,
} from '../../../../../types/settings/coordinateGrid';
import type { TimelineData } from '../../../../../types/timeline/core';
import type { ReportChartView } from '../../../../../types/settings/reportChartView';
import { matchesCount, type CountResult } from './instanceCounts';

function numericAxis(
  min: number,
  max: number,
  divisions: number,
  reverse: boolean,
) {
  const edges = axisEdges(min, max, divisions)!;
  const edge = (i: number) => edges[i];
  const ranges = Array.from(
    { length: divisions },
    (_, i) =>
      '[' + edge(i) + ', ' + edge(i + 1) + (i + 1 === divisions ? ']' : ')'),
  );
  return {
    labels: reverse ? [...ranges].reverse() : ranges,
    locate(value: string) {
      if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)) return;
      const n = Number(value);
      if (n < min || n > max) return;
      // Use the displayed edge directly. Multiplying back can round a
      // boundary into its neighbour, e.g. 4.1 * 30 < 123.
      for (let i = 1; i < divisions; ++i) if (n < edge(i)) return ranges[i - 1];
      return ranges[divisions - 1];
    },
  };
}

/** Local categorical or explicitly configured numeric axes. Never infer coordinates from label text, order or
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
  const grid = view.grid;
  if (
    grid &&
    (!heat ||
      !validGrid(grid) ||
      grid.columns * grid.rows * series.length > 1024)
  )
    return;
  const xBins =
    grid &&
    numericAxis(
      grid.xMin ?? 0,
      grid.xMax,
      grid.columns,
      grid.origin.endsWith('Right'),
    );
  const yBins =
    grid &&
    numericAxis(
      grid.yMin ?? 0,
      grid.yMax,
      grid.rows,
      grid.origin.startsWith('bottom'),
    );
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
    const [rawX] = xs,
      [rawY = ''] = ys;
    const x = xBins ? xBins.locate(rawX) : rawX;
    const y = yBins ? yBins.locate(rawY) : rawY;
    for (const [i, input] of series.entries()) {
      if (!matchesCount(scene, input)) continue;
      if (
        x === undefined ||
        y === undefined ||
        xs.size !== 1 ||
        (heat && ys.size !== 1)
      ) {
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
    columns: xBins?.labels ?? sorted(columns),
    rows: yBins?.labels ?? sorted(rows),
    omitted,
    read: (i: number, x: string, y = '') => cells.get(key(i, x, y)) ?? [],
  };
}
