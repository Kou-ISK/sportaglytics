import { Box, Button, Stack, TextField, Typography } from '@mui/material';
import type { ReactElement } from 'react';
import type { ReportMetricResult } from '../components/Controls/domain/reportMetrics';
import {
  chartStyles,
  chartLabels,
  type ReportChartView,
} from '../../../types/settings/reportChartView';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../types/ipc/analysisWindow';

type Points = NonNullable<ReportMetricResult['points']>;
const titles = {
  bar: '横棒',
  column: '縦棒',
  stackedBar: '積み上げ横棒',
  stackedColumn: '積み上げ縦棒',
  pie: '円',
  donut: 'ドーナツ',
};
const modes = { value: '値', share: '割合', both: '値と割合' };
export function ChartOptions({
  view,
  counts,
  change,
}: {
  view?: ReportChartView;
  counts: boolean;
  change: (view?: ReportChartView) => void;
}): ReactElement {
  return (
    <Stack spacing={1}>
      <Typography variant="caption">
        この作業文書での表示を選びます。純正の保存形式や元の式は変更しません。
      </Typography>
      <Stack direction="row" spacing={1}>
        <TextField
          select
          fullWidth
          size="small"
          label="グラフ形式"
          value={view?.style ?? ''}
          slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
          onChange={(event) => {
            const style = chartStyles.find((s) => s === event.target.value);
            change(
              style ? { style, labels: view?.labels ?? 'value' } : undefined,
            );
          }}
        >
          <option value="">自動（横棒）</option>
          {chartStyles.map((s) => (
            <option key={s} value={s}>
              {titles[s]}
            </option>
          ))}
        </TextField>
        {view && counts && (
          <TextField
            select
            fullWidth
            size="small"
            label="表示内容"
            value={view.labels}
            slotProps={{ select: { native: true } }}
            onChange={(event) => {
              const labels = chartLabels.find((l) => l === event.target.value);
              if (labels) change({ ...view, labels });
            }}
          >
            {chartLabels.map((l) => (
              <option key={l} value={l}>
                {modes[l]}
              </option>
            ))}
          </TextField>
        )}
      </Stack>
    </Stack>
  );
}

// Plot only the evaluated points. Preserve series indexes (including zeros)
// for the same evidence dispatch from a shape and its keyboard button.
export function ReportChart({
  points,
  view,
  linked,
  onPlay,
}: {
  points: Points;
  view?: ReportChartView;
  linked?: boolean[];
  onPlay?: (index: number) => void;
}): ReactElement {
  const style = view?.style ?? 'bar';
  const percent = points[0].display.endsWith('%');
  const total = points.reduce((sum, p) => sum + p.value, 0);
  const shares = !percent && view && view.labels !== 'value';
  const label = (p: Points[number]) => {
    if (!shares) return p.display;
    const ratio = total
      ? Number(((100 * p.value) / total).toFixed(1)) + '%'
      : '—';
    return view.labels === 'both' ? p.display + ' · ' + ratio : ratio;
  };
  const max = percent ? 100 : Math.max(1, ...points.map((p) => p.value));
  const disabled = (i: number) =>
    !points[i].value || points[i].value > MAX_ANALYSIS_REVIEW_IDS;
  const radial = style === 'pie' || style === 'donut';
  const height = radial ? 190 : style === 'stackedBar' ? 42 : 150;
  let accumulated = 0;
  return (
    <Stack spacing={1} role="group" aria-label="CHART の系列">
      {style !== 'bar' && total > 0 && (
        <Box
          component="svg"
          role="img"
          aria-label={titles[style] + 'グラフ'}
          viewBox={`0 0 300 ${height}`}
          sx={{ width: '100%', maxHeight: height }}
        >
          {points.map((p, i) => {
            if (!p.value) return null;
            const start = accumulated / total;
            accumulated += p.value;
            const size = p.value / total;
            const play =
              linked?.[i] && onPlay && !disabled(i)
                ? () => onPlay(i)
                : undefined;
            const props = {
              fill: p.fill,
              onClick: play,
              cursor: play ? 'pointer' : 'default',
            };
            const title = <title>{p.name + ' · ' + label(p)}</title>;
            if (radial) {
              // Two arcs also cover a single nonempty series without an empty seam.
              const at = (fraction: number, r: number) => {
                const angle = 2 * Math.PI * fraction;
                return `${150 + Math.sin(angle) * r} ${95 - Math.cos(angle) * r}`;
              };
              const end = accumulated / total,
                middle = (start + end) / 2;
              const inner =
                style === 'pie'
                  ? 'L150 95'
                  : `L${at(end, 46)} A46 46 0 0 0 ${at(middle, 46)} A46 46 0 0 0 ${at(start, 46)}`;
              return (
                <path
                  key={i}
                  {...props}
                  d={`M${at(start, 90)} A90 90 0 0 1 ${at(middle, 90)} A90 90 0 0 1 ${at(end, 90)} ${inner} Z`}
                >
                  {title}
                </path>
              );
            }
            const width = 300 / points.length;
            if (style === 'column')
              return (
                <rect
                  key={i}
                  {...props}
                  x={(i + 0.1) * width}
                  y={height * (1 - p.value / max)}
                  width={width * 0.8}
                  height={(height * p.value) / max}
                >
                  {title}
                </rect>
              );
            return style === 'stackedBar' ? (
              <rect
                key={i}
                {...props}
                x={300 * start}
                y={0}
                width={300 * size}
                height={height}
              >
                {title}
              </rect>
            ) : (
              <rect
                key={i}
                {...props}
                x={100}
                y={height * (1 - accumulated / total)}
                width={100}
                height={height * size}
              >
                {title}
              </rect>
            );
          })}
        </Box>
      )}
      {!total && shares && (
        <Typography variant="caption">合計0件のため割合なし</Typography>
      )}
      {points.map((p, i) => {
        const info = (
          <Stack component="span" spacing={0.5}>
            <Stack component="span" direction="row" alignItems="center" gap={1}>
              <Box
                component="span"
                sx={{
                  display: 'inline-block',
                  width: 12,
                  height: 12,
                  borderRadius: 0.5,
                  flexShrink: 0,
                  backgroundColor: p.fill,
                }}
              />
              <Typography component="span" variant="body2" sx={{ flex: 1 }}>
                {p.name}
              </Typography>
              <Typography component="output" variant="subtitle2">
                {label(p)}
              </Typography>
            </Stack>
            {style === 'bar' && (
              <Stack
                component="span"
                sx={{
                  height: 10,
                  bgcolor: 'action.hover',
                  borderRadius: 1,
                  overflow: 'hidden',
                }}
              >
                <Stack
                  component="span"
                  sx={{
                    height: '100%',
                    width: (100 * p.value) / max + '%',
                    backgroundColor: p.fill,
                  }}
                />
              </Stack>
            )}
          </Stack>
        );
        return linked?.[i] && onPlay ? (
          <Button
            key={i}
            aria-label={p.name + ' の場面を再生'}
            disabled={disabled(i)}
            onClick={() => onPlay(i)}
            sx={{ display: 'block', textTransform: 'none', textAlign: 'left' }}
          >
            {info}
          </Button>
        ) : (
          <Box key={i}>{info}</Box>
        );
      })}
      <Typography variant="caption">
        {view
          ? '作業文書の表示 · ' + titles[style]
          : 'Report の棒表示 · 元のグラフ形式は未確認'}
        {shares &&
          ' · 割合は系列の合計に対する比率です。同じ場面が複数系列に入る場合があります。'}
      </Typography>
    </Stack>
  );
}
