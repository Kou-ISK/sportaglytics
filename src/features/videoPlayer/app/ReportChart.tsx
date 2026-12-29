import { ChartPlot, chartScale, titles } from '../components/Controls/ChartPlot';
import { CoordinateOptions } from './CoordinateOptions';
import { Box, Button, Stack, TextField, Typography } from '@mui/material';
import type { ReactElement } from 'react';
import type { ReportMetricResult } from '../components/Controls/domain/reportMetrics';
import {
  stacked,
  chartStyles,
  chartLabels,
  type ReportChartView,
} from '../../../types/settings/reportChartView';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../types/ipc/analysisWindow';

type Points = NonNullable<ReportMetricResult['points']>;
const modes = { value: '値', share: '割合', both: '値と割合' };
export function ChartOptions({
  view,
  observed,
  counts,
  groups,
  change,
}: {
  observed?: unknown;
  view?: ReportChartView;
  counts: boolean;
  groups: string[];
  change: (view?: ReportChartView) => void;
}): ReactElement {
  const axis = (
    field: 'xAxis' | 'yAxis' | 'categoryGroup',
    label: string,
    group = false,
  ) => {
    if (!view) return null;
    const value = view[field] ?? '';
    return (
      <TextField
        fullWidth
        size="small"
        select={group}
        label={label}
        value={value}
        slotProps={
          group
            ? { select: { native: true }, inputLabel: { shrink: true } }
            : { htmlInput: { maxLength: 128 } }
        }
        onChange={(event) => {
          const next = { ...view };
          if (event.target.value) next[field] = event.target.value;
          else delete next[field];
          change(next);
        }}
      >
        {group ? (
          <>
            <option value="">
              {field === 'categoryGroup' ? '全体で1本' : '選択してください'}
            </option>
            {value && !groups.includes(value) && (
              <option value={value}>{value}（対象なし）</option>
            )}
            {groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </>
        ) : undefined}
      </TextField>
    );
  };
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
              style
                ? stacked(style) && view && stacked(view.style)
                  ? { ...view, style }
                  : { style, labels: view?.labels ?? 'value' }
                : undefined,
            );
          }}
        >
          <option value="">自動（横棒）</option>
          {chartStyles.map((s) => (
            <option key={s} value={s} disabled={s === 'heatMap' && !counts}>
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
      {view?.style === 'heatMap' && (
        <>
          {axis('xAxis', 'X軸のラベルグループ', true)}
          {axis('yAxis', 'Y軸のラベルグループ', true)}
          <CoordinateOptions observed={observed} grid={view.grid} change={grid=>{
            const next={...view};
            if(grid) next.grid=grid;
            else delete next.grid;
            change(next);
          }}/>
        </>
      )}
      {view && stacked(view.style) && (
        <>
          <Stack direction="row" spacing={1}>
            {axis('xAxis', 'X軸名')}
            {axis('yAxis', 'Y軸名')}
          </Stack>
          {counts && axis('categoryGroup', '棒を分けるラベルグループ', true)}
        </>
      )}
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
  chooseSource = false,
  scale,
}: {
  points: Points;
  view?: ReportChartView;
  linked?: boolean[];
  onPlay?: (index: number) => void;
  chooseSource?: boolean;
  scale?: number;
}): ReactElement {
  const plot = chartScale(points, view, scale);
  const { style, percent, total, shares, label, max, extent } = plot;
  const disabled = (i: number) =>
    !points[i].value || (!chooseSource && points[i].value > MAX_ANALYSIS_REVIEW_IDS);
  return (
    <Stack spacing={1} role="group" aria-label="CHART の系列">
      {stacked(style) && view?.yAxis && (
        <Typography variant="caption">Y · {view.yAxis}</Typography>
      )}
      {style !== 'bar' && total > 0 && (
        <ChartPlot plot={plot} enabled={(i) => !!linked?.[i] && !disabled(i)} onPlay={onPlay} />
      )}
      {stacked(style) && total > 0 && (
        <Typography variant="caption">
          {style === 'stackedBar' ? '横' : '縦'}目盛 · 0 —{' '}
          {Number(extent.toFixed(3))}
          {percent ? '%' : '件'}
        </Typography>
      )}
      {stacked(style) && view?.xAxis && (
        <Typography variant="caption">X · {view.xAxis}</Typography>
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
            aria-label={p.name + (chooseSource ? ' の参照先を選択' : ' の場面を再生')}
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
