import { observedGrid } from '../../../types/settings/observedChart';
import { Stack, TextField, Typography } from '@mui/material';
import {
  origins,
  type CoordinateGrid,
} from '../../../types/settings/coordinateGrid';

export function CoordinateOptions({
  grid,
  observed,
  change,
}: {
  observed?: unknown;
  grid?: CoordinateGrid;
  change: (g?: CoordinateGrid) => void;
}) {
  const saved=observedGrid(observed);
  return (
    <>
      <TextField
        select
        size="small"
        label="座標の原点"
        slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
        value={grid?.origin ?? ''}
        onChange={(e) => {
          const origin = origins.find((o) => o === e.target.value);
          change(
            origin
              ? { xMax: 0, yMax: 0, columns: 10, rows: 10, ...saved, ...grid, origin }
              : undefined,
          );
        }}
      >
        <option value="">カテゴリ別（座標なし）</option>
        {origins.map((o, i) => (
          <option key={o} value={o}>
            {['左上', '左下', '右上', '右下'][i]}
          </option>
        ))}
      </TextField>
      {grid && (
        <>
          {saved && <Typography variant="caption">原本の範囲 X 0〜{saved.xMax}、Y 0〜{saved.yMax}、{saved.rows}行×{saved.columns}列。軸名と原点は選択してください。</Typography>}
          <Typography variant="caption">
            作業文書の数値座標です。各軸は0から指定した正の整数まで。境界は大きい側に含め、最大値も集計します。分割数は各1〜32です。
          </Typography>
          <Stack direction="row" spacing={1}>
            {(['xMax', 'yMax', 'columns', 'rows'] as const).map((field, i) => (
              <TextField
                key={field}
                fullWidth
                size="small"
                label={['X上限', 'Y上限', '列数', '行数'][i]}
                value={grid[field] || ''}
                onChange={(e) => {
                  const text = e.target.value;
                  if (/^\d{0,15}$/.test(text))
                    change({ ...grid, [field]: Number(text) });
                }}
              />
            ))}
          </Stack>
        </>
      )}
    </>
  );
}
