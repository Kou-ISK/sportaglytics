import {validChartRecord} from './observedChart';
// Explicit working-document axes. No archive enum is interpreted here.
export const origins = [
  'topLeft',
  'bottomLeft',
  'topRight',
  'bottomRight',
] as const;
export type CoordinateGrid = {
  xMin?: number;
  yMin?: number;
  xMax: number;
  yMax: number;
  columns: number;
  rows: number;
  origin: (typeof origins)[number];
};

// Interpolate decimal endpoints as scaled integers to avoid moving e.g.
// 0.3 to the lower bin on a 0.1..0.5 axis. Reject indistinguishable cells.
export function axisEdges(
  min: number,
  max: number,
  divisions: number,
): number[] | undefined {
  if (
    !Number.isInteger(divisions) ||
    divisions < 1 ||
    divisions > 32 ||
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    min >= max
  )
    return;
  const decimals = (value: number) =>
    /^-?\d+(?:\.(\d{1,6}))?$/.exec(String(value));
  const a = decimals(min),
    b = decimals(max);
  if (!a || !b) return;
  const scale = 10 ** Math.max(a[1]?.length ?? 0, b[1]?.length ?? 0);
  const start = Math.round(min * scale),
    end = Math.round(max * scale);
  if (
    ![start, end].every(Number.isSafeInteger) ||
    start / scale !== min ||
    end / scale !== max
  )
    return;
  const edges = [min];
  for (let i = 1; i < divisions; i++) {
    const edge = (start * (divisions - i) + end * i) / (scale * divisions);
    if (!(edge > edges[i - 1] && edge < max)) return;
    edges.push(edge);
  }
  return [...edges, max];
}
export function validGrid(grid: CoordinateGrid): boolean {
  return (
    !!grid &&
    typeof grid === 'object' &&
    !Array.isArray(grid) &&
    Object.keys(grid).every((key) =>
      ['xMin', 'yMin', 'xMax', 'yMax', 'rows', 'columns', 'origin'].includes(
        key,
      ),
    ) &&
    origins.includes(grid.origin) &&
    !!axisEdges(
      grid.xMin === undefined ? 0 : grid.xMin,
      grid.xMax,
      grid.columns,
    ) &&
    !!axisEdges(grid.yMin === undefined ? 0 : grid.yMin, grid.yMax, grid.rows)
  );
}
export function sameGrid(a?: CoordinateGrid, b?: CoordinateGrid): boolean {
  return (
    a === b ||
    (!!a &&
      !!b &&
      (a.xMin ?? 0) === (b.xMin ?? 0) &&
      (a.yMin ?? 0) === (b.yMin ?? 0) &&
      a.xMax === b.xMax &&
      a.yMax === b.yMax &&
      a.rows === b.rows &&
      a.columns === b.columns &&
      a.origin === b.origin)
  );
}

// Applied only after explicit Heat Map and origin selection. Never assign
// enum semantics, synthesize group names, or take another chart's bounds.
export function observedGrid(value:unknown) {
  if (!validChartRecord(value)) return;
  const {heatMapXMin:xMin,heatMapYMin:yMin,heatMapXMax:xMax,heatMapYMax:yMax,heatMapRows:rows,heatMapColumns:columns}=value;
  if (xMin===undefined||yMin===undefined||xMax===undefined||yMax===undefined||
      rows===undefined||columns===undefined||!axisEdges(xMin,xMax,columns)||!axisEdges(yMin,yMax,rows))return;
  return {xMax,yMax,rows,columns,...(xMin!==0 && {xMin}),...(yMin!==0 && {yMin})};
}
