import { useMemo, useState, type ReactElement } from 'react';
import { Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../types/ipc/analysisWindow';
import type { TimelineData } from '../../../types/timeline/core';
import type { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';
import {
  aggregateChart,
  type ChartSource,
} from '../components/Controls/domain/aggregateChart';
import { ReportChart } from './ReportChart';

export function CombinedChart({
  options,
  scripted,
  preview,
}: {
  options: ChartSource[];
  scripted: ReturnType<typeof resolveRecordingLayout>;
  preview: (index: number, items: TimelineData[]) => void;
}): ReactElement | null {
  const [selected, choose] = useState('');
  const charts =
    scripted.layout?.buttons.filter(
      (button) =>
        scripted.metrics?.get(button.id)?.chart?.length &&
        !button.reportChartView?.categoryGroup &&
        button.reportChartView?.style !== 'heatMap',
    ) ?? [];
  const current = charts.find((b) => b.id === selected) ?? charts[0];
  const id = current?.id;
  const result = useMemo(
    () => (id ? aggregateChart(scripted, id, options) : undefined),
    [scripted, options, id],
  );
  if (!current) return null;
  const points = result?.value.points;
  return (
    <Stack role="group" aria-label="チャートの合算" spacing={1}>
      <TextField
        select
        size="small"
        value={id}
        label="合算するチャート"
        onChange={(event) => choose(event.target.value)}
      >
        {charts.map((b, i) => (
          <MenuItem key={b.id} value={b.id}>
            {i + 1} · {b.name || b.scriptIdentifier || b.id}
          </MenuItem>
        ))}
      </TextField>
      {!result ? (
        <Typography>
          行番号を使う系列や、参照先の行・場面・時刻を特定できない系列は合算できません。
        </Typography>
      ) : !points ? (
        <Typography>{result.value.display}</Typography>
      ) : (
        <>
          <Typography>全タイムライン合計 · {result.value.display}</Typography>
          <Typography variant="caption">
            各タイムラインを個別に数え、割合は合計時間から計算します。映像は参照先ごとに再生します。
          </Typography>
          <ReportChart points={points} view={result.view} />
          {result.linked.some(Boolean) &&
            result.sources.map(({ title, inputs, media }, index) => (
              <Stack
                key={index}
                direction="row"
                alignItems="center"
                flexWrap="wrap"
              >
                <Typography variant="body2">{title}</Typography>
                {inputs.map(
                  ({ count }, i) =>
                    result.linked[i] && (
                      <Button
                        key={i}
                        aria-label={
                          title +
                          ' · ' +
                          (i + 1) +
                          ' · ' +
                          points[i].name +
                          ' の場面を再生'
                        }
                        disabled={
                          !media || !count || count > MAX_ANALYSIS_REVIEW_IDS
                        }
                        onClick={() => {
                          const scenes = result.clips(index, i);
                          if (
                            scenes?.length &&
                            scenes.length <= MAX_ANALYSIS_REVIEW_IDS
                          )
                            preview(index, scenes);
                        }}
                      >
                        {points[i].name} · {count}件
                      </Button>
                    ),
                )}
              </Stack>
            ))}
        </>
      )}
    </Stack>
  );
}
