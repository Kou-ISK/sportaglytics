// Snapshot data only. The same object is also stored on non-chart buttons.
// These integers never select a chart, axes, a point style or an input role.
export const chartIntegers = [
  'type', 'heatMapField', 'heatMapPointShape', 'heatMapOrigin',
  'heatMapRows', 'heatMapColumns',
] as const;
export const chartBounds = [
  'heatMapXMin', 'heatMapXMax', 'heatMapYMin', 'heatMapYMax',
] as const;
export type ObservedChart = Partial<Record<
  (typeof chartIntegers)[number] | (typeof chartBounds)[number], number
>> & { heatMapFieldIsPortrait?: boolean };

export function validChartRecord(value: unknown): value is ObservedChart {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return entries.length > 0 && entries.every(([key, field]) => {
    if (key === 'heatMapFieldIsPortrait') return typeof field === 'boolean';
    if (typeof field !== 'number') return false;
    if (chartBounds.some(k => k === key)) return Number.isFinite(field);
    return chartIntegers.some(k => k === key) && Number.isSafeInteger(field) && field >= 0;
  });
}

export function observedChartDetails(value: unknown): string | undefined {
  if (value === 'unreadable') return 'グラフ属性の一部を読み取れません。';
  if (!validChartRecord(value)) return;
  const values: string[] = [];
  const add = (label: string, n: number | undefined) => {
    if (n !== undefined) values.push(label + ' ' + n);
  };
  add('種類', value.type);
  add('フィールド', value.heatMapField);
  add('原点', value.heatMapOrigin);
  add('点形状', value.heatMapPointShape);
  if (value.heatMapFieldIsPortrait !== undefined)
    values.push(value.heatMapFieldIsPortrait ? '縦向き' : '横向き');
  add('行', value.heatMapRows);
  add('列', value.heatMapColumns);
  add('X 下限', value.heatMapXMin);
  add('X 上限', value.heatMapXMax);
  add('Y 下限', value.heatMapYMin);
  add('Y 上限', value.heatMapYMax);
  return 'グラフ保存値（参考） ' + values.join(' ／ ') + '。番号は描画や入力に適用しません。';
}

// Applied only after explicit Heat Map and origin selection. Never assign
// enum semantics, synthesize group names, or take another chart's bounds.
export function observedGrid(value:unknown) {
  if (!validChartRecord(value) || value.heatMapXMin!==0 || value.heatMapYMin!==0) return;
  const {heatMapXMax:xMax,heatMapYMax:yMax,heatMapRows:rows,heatMapColumns:columns}=value;
  if (xMax===undefined||yMax===undefined||rows===undefined||columns===undefined||
    ![xMax,yMax,rows,columns].every(n=>Number.isSafeInteger(n)&&n>0)||rows>32||columns>32)return;
  return {xMax,yMax,rows,columns};
}
