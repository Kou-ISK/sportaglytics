// Explicit working-document axes. No archive enum is interpreted here.
export const origins = [
  'topLeft',
  'bottomLeft',
  'topRight',
  'bottomRight',
] as const;
export type CoordinateGrid = {
  xMax: number;
  yMax: number;
  columns: number;
  rows: number;
  origin: (typeof origins)[number];
};
export function validGrid(grid: CoordinateGrid) {
  return (
    !!grid &&
    typeof grid === 'object' &&
    Object.keys(grid).length === 5 &&
    origins.includes(grid.origin) &&
    [grid.rows, grid.columns].every(
      (n) => Number.isInteger(n) && n >= 1 && n <= 32,
    ) &&
    [grid.xMax, grid.yMax].every((n) => Number.isSafeInteger(n) && n >= 1)
  );
}
export function sameGrid(a?: CoordinateGrid, b?: CoordinateGrid) {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.xMax === b.xMax &&
      a.yMax === b.yMax &&
      a.rows === b.rows &&
      a.columns === b.columns &&
      a.origin === b.origin)
  );
}
