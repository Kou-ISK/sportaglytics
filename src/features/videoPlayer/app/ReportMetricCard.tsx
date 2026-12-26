import { detached } from './useReportPackages';
import { Button, Stack, Typography } from '@mui/material';
import type { ReactElement } from 'react';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import type { ReportMetricResult } from '../components/Controls/domain/reportMetrics';
import { GroupedChart } from './GroupedChart';
import { ReportChart } from './ReportChart';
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
        source={source}
        result={result}
        linked={result.linkedSeries}
        onPlay={
          detached(source) && !source.playable
            ? undefined
            : (i) => playChartSeries(source, result.inputs[i])
        }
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
  source,
  result,
  linked,
  onPlay,
}: {
  linked?: boolean[];
  onPlay?: (index: number) => void;
  source: TimelineWindowSyncPayload;
  result: ReportMetricResult;
}): ReactElement {
  if (
    result.chartView &&
    (result.chartView.style === 'heatMap' || result.chartView.categoryGroup)
  )
    return (
      <GroupedChart
        source={source}
        result={result}
        view={result.chartView}
        interactive={!!onPlay}
      />
    );
  if (result.points) {
    return (
      <ReportChart
        points={result.points}
        view={result.chartView}
        linked={linked}
        onPlay={onPlay}
      />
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
