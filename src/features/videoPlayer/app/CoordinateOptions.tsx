import { Stack, TextField, Typography } from '@mui/material';
import {
  origins,
  observedGrid,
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
  const saved = observedGrid(observed);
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
              ? {
                  xMax: 0,
                  yMax: 0,
                  columns: 10,
                  rows: 10,
                  ...(grid ?? saved),
                  origin,
                }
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
          {saved && (
            <Typography variant="caption">
              原本の範囲 X {saved.xMin ?? 0}〜{saved.xMax}、Y {saved.yMin ?? 0}
              〜{saved.yMax}、{saved.rows}行×{saved.columns}
              列。軸名と原点は選択してください。
            </Typography>
          )}
          <Typography variant="caption">
            作業文書の数値座標です。上下限には負数と小数（6桁まで）も指定できます。境界は大きい側に含め、最大値も集計します。分割数は各1〜32です。
          </Typography>
          <Stack direction="row" spacing={1}>
            {(['xMin', 'xMax', 'yMin', 'yMax', 'columns', 'rows'] as const).map(
              (field, i) => (
                <TextField
                  key={field}
                  fullWidth
                  size="small"
                  type="number"
                  slotProps={{
                    htmlInput: {
                      step: i < 4 ? 'any' : 1,
                      ...(i >= 4 && { min: 1, max: 32 }),
                    },
                  }}
                  label={
                    ['X下限', 'X上限', 'Y下限', 'Y上限', '列数', '行数'][i]
                  }
                  value={Number.isNaN(grid[field]) ? '' : (grid[field] ?? 0)}
                  onChange={(e) =>
                    change({
                      ...grid,
                      [field]:
                        e.target.value === ''
                          ? Number.NaN
                          : Number(e.target.value),
                    })
                  }
                />
              ),
            )}
          </Stack>
        </>
      )}
    </>
  );
}
