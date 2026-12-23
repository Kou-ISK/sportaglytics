import { useMemo } from 'react';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import type { ReportChartView } from '../../../types/settings/reportChartView';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../types/ipc/analysisWindow';
import { chartCells } from '../components/Controls/domain/chartCells';
import type { ReportMetricResult } from '../components/Controls/domain/reportMetrics';
import { ReportChart } from './ReportChart';
import { sendEvidence } from './InstanceCountReport';

export function GroupedChart({
  source,
  result,
  view,
  interactive,
}: {
  source: TimelineWindowSyncPayload;
  result: ReportMetricResult;
  view: ReportChartView;
  interactive: boolean;
}) {
  const data = useMemo(
    () =>
      result.points?.length === result.inputs.length &&
      result.points.every((p) => p.display.endsWith('件'))
        ? chartCells(source.timeline, result.inputs, view)
        : undefined,
    [source.timeline, result.inputs, result.points, view],
  );
  if (!data || !result.points)
    return (
      <Alert severity="warning">
        集計できません。件数の式、場面IDの重複、軸の範囲（各32値、計1024セルまで）を確認してください。
      </Alert>
    );
  const { columns, rows, read, omitted } = data;
  const play = (i: number, x: string, y?: string) => {
    if (!interactive || !result.linkedSeries?.[i]) return;
    const scenes = read(i, x, y);
    sendEvidence(source, scenes.length, scenes, 'play');
  };
  const max = Math.max(
    1,
    ...columns.map((x) =>
      result.inputs.reduce((n, _, i) => n + read(i, x).length, 0),
    ),
  );
  const heat = view.style === 'heatMap';
  return (
    <Stack spacing={1}>
      <Typography variant="caption">
        {heat
          ? 'ヒートマップ · X軸 ' + view.xAxis + ' ／ Y軸 ' + view.yAxis
          : '積み上げ · ' + view.categoryGroup}
        {view.grid && ' · 数値座標（範囲外・非数値も除外）'}
        {' · 各軸で値がない場面と複数の異なる値を持つ場面は除外します。'}
      </Typography>
      {!columns.length && (
        <Alert severity="info">軸に対応する場面がありません。</Alert>
      )}
      {heat ? (
        result.points.map((p, i) => {
          const counts = rows.flatMap((y) =>
            columns.map((x) => read(i, x, y).length),
          );
          const peak = Math.max(1, ...counts);
          const total = counts.reduce((n, v) => n + v, 0);
          return (
            <Box key={i} sx={{ overflowX: 'auto' }}>
              <Typography variant="subtitle2">
                {p.name} · {total}件（除外 {omitted[i]}件）
              </Typography>
              {!!columns.length && (
                <Box
                  component="table"
                  aria-label={p.name + ' のヒートマップ'}
                  sx={{
                    width: '100%',
                    textAlign: 'center',
                    fontSize: 'body2.fontSize',
                  }}
                >
                  <thead>
                    <tr>
                      <th scope="col">
                        {view.yAxis} ＼ {view.xAxis}
                      </th>
                      {columns.map((x) => (
                        <th scope="col" key={x}>
                          {x}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((y) => (
                      <tr key={y}>
                        <th scope="row">{y}</th>
                        {columns.map((x) => {
                          const n = read(i, x, y).length;
                          const share = total
                            ? Number(((100 * n) / total).toFixed(1)) + '%'
                            : '—';
                          const label =
                            view.labels === 'value'
                              ? n + '件'
                              : view.labels === 'both'
                                ? n + '件 · ' + share
                                : share;
                          return (
                            <Box
                              component="td"
                              key={x}
                              sx={{
                                backgroundColor:
                                  'color-mix(in srgb, ' +
                                  p.fill +
                                  ' ' +
                                  (45 * n) / peak +
                                  '%, transparent)',
                                whiteSpace: 'nowrap',
                                p: 0.5,
                              }}
                            >
                              {interactive &&
                              result.linkedSeries?.[i] &&
                              n > 0 ? (
                                <Button
                                  color="inherit"
                                  size="small"
                                  aria-label={
                                    p.name +
                                    ' · ' +
                                    x +
                                    ' / ' +
                                    y +
                                    ' · ' +
                                    n +
                                    '件を再生'
                                  }
                                  disabled={n > MAX_ANALYSIS_REVIEW_IDS}
                                  onClick={() => play(i, x, y)}
                                >
                                  {label}
                                </Button>
                              ) : (
                                label
                              )}
                            </Box>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </Box>
              )}
            </Box>
          );
        })
      ) : (
        <>
          {result.points.map((p, i) => (
            <Typography key={i} variant="caption">
              {p.name} · 除外 {omitted[i]}件
            </Typography>
          ))}
          {columns.map((x) => (
            <Stack
              key={x}
              role="group"
              aria-label={view.categoryGroup + ' · ' + x}
            >
              <Typography variant="subtitle2">{x}</Typography>
              <ReportChart
                view={view}
                scale={max}
                linked={result.linkedSeries}
                onPlay={interactive ? (i) => play(i, x) : undefined}
                points={result.points!.map((p, i) => {
                  const value = read(i, x).length;
                  return { ...p, value, display: value + '件' };
                })}
              />
            </Stack>
          ))}
        </>
      )}
    </Stack>
  );
}
