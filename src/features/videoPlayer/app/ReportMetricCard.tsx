import { Button, Stack, Typography } from '@mui/material';
import type { ReactElement } from 'react';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import type { ReportMetricResult } from '../components/Controls/domain/reportMetrics';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../types/ipc/analysisWindow';
import { ReportEvidence, playChartSeries } from './InstanceCountReport';

export function ReportMetricCard({
  source,
  result,
  onEdit,
}: {
  source: TimelineWindowSyncPayload;
  result: ReportMetricResult;
  onEdit?: () => void;
}): ReactElement {
  return (
    <Stack
      component="section"
      aria-label={result.name}
      spacing={1}
      sx={{
        p: 1.5,
        border: 1,
        borderColor: 'divider',
        minWidth: 0,
        overflowWrap: 'anywhere',
      }}
    >
      <Typography variant="subtitle2">{result.name}</Typography>
      <MetricDisplay
        result={result}
        linked={result.linkedSeries}
        onPlay={(i) => playChartSeries(source, result.inputs[i])}
      />
      {onEdit && <Button onClick={onEdit}>式を編集</Button>}
      <details>
        <Typography
          component="summary"
          variant="body2"
          sx={{ cursor: 'pointer' }}
        >
          計算に使った場面
        </Typography>
        {result.inputs.map((input, index) => (
          <Stack key={index} spacing={0.5} sx={{ pt: 1 }}>
            {result.points && (
              <Typography variant="subtitle2">
                {result.points[index].name}
              </Typography>
            )}
            {input.seconds !== undefined && (
              <Typography variant="caption">
                合計 {Number(input.seconds.toFixed(3))} 秒
              </Typography>
            )}
            <ReportEvidence result={input} source={source} />
          </Stack>
        ))}
      </details>
    </Stack>
  );
}

export function MetricDisplay({
  result,
  linked,
  onPlay,
}: {
  linked?: boolean[];
  onPlay?: (index: number) => void;
  result: Pick<ReportMetricResult, 'display' | 'fill' | 'points'>;
}): ReactElement {
  if (result.points) {
    const percent = result.points[0].display.endsWith('%');
    const max = percent
      ? 100
      : Math.max(1, ...result.points.map((point) => point.value));
    return (
      <Stack spacing={1} role="group" aria-label="CHART の系列">
        {result.points.map((point, index) => (
          <Stack key={index}>
            {linked?.[index] && onPlay ? (
              <Button
                aria-label={point.name + ' の場面を再生'}
                disabled={!point.value || point.value > MAX_ANALYSIS_REVIEW_IDS}
                onClick={() => onPlay(index)}
                sx={{
                  display: 'block',
                  textTransform: 'none',
                  textAlign: 'left',
                }}
              >
                <Series point={point} max={max} />
              </Button>
            ) : (
              <Series point={point} max={max} />
            )}
          </Stack>
        ))}
        <Typography variant="caption">
          Report の棒表示 · 元のグラフ形式は未確認
        </Typography>
      </Stack>
    );
  }
  return (
    <Stack direction="row" alignItems="center" spacing={1}>
      {result.fill && (
        <Stack
          aria-label="集計の指定色"
          role="img"
          sx={{
            width: 20,
            height: 20,
            border: 1,
            borderColor: 'divider',
            backgroundColor: result.fill,
          }}
        />
      )}
      <Typography component="output" variant="h6">
        {result.display}
      </Typography>
    </Stack>
  );
}

function Series({
  point,
  max,
}: {
  point: NonNullable<ReportMetricResult['points']>[number];
  max: number;
}): ReactElement {
  return (
    <>
      <Stack
        component="span"
        direction="row"
        justifyContent="space-between"
        gap={1}
      >
        <Typography component="span" variant="body2">
          {point.name}
        </Typography>
        <Typography component="output" variant="subtitle2">
          {point.display}
        </Typography>
      </Stack>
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
            width: (100 * point.value) / max + '%',
            backgroundColor: point.fill,
          }}
        />
      </Stack>
    </>
  );
}
