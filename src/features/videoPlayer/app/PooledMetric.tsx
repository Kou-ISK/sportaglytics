import { useMemo, useState, type ReactElement } from 'react';
import { Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { reportPrograms } from '../components/Controls/domain/reportMetrics';
import {
  pooledMeasurement,
  type ChartSource,
} from '../components/Controls/domain/aggregateChart';
import type { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';
import type { PlaySelection } from '../components/Controls/domain/reportReel';

// Reuse the compiled single-timeline program. Navigation and selection never
// create new script authority or run the action attached to a metric.
export function PooledMetric({
  scripted,
  options,
  playAll,
}: {
  scripted: ReturnType<typeof resolveRecordingLayout>;
  options: ChartSource[];
  playAll: PlaySelection;
}): ReactElement | null {
  const [selected, choose] = useState('');
  const choices = useMemo(() => {
    const programs = reportPrograms(scripted);
    return (
      scripted.layout?.buttons.filter((b) => {
        const program = programs.get(b.id);
        return (
          program &&
          !program.chart &&
          program.operations.some((op) => op.kind === 'measure') &&
          !program.operations.some(
            (op) =>
              op.kind === 'measure' && (op.statistic || op.query.rowPosition),
          )
        );
      }) ?? []
    );
  }, [scripted]);
  const id = (choices.find((b) => b.id === selected) ?? choices[0])?.id;
  const result = useMemo(
    () => (id ? pooledMeasurement(scripted, id, options) : undefined),
    [options, id, scripted],
  );
  if (!id) return null;
  return (
    <Stack role="group" aria-label="選択した試合の計算式" spacing={1}>
      <TextField
        label="合算する指標"
        select
        size="small"
        value={id}
        onChange={(e) => choose(e.target.value)}
      >
        {choices.map((b, i) => (
          <MenuItem key={b.id} value={b.id}>
            {i + 1} · {b.name || b.scriptIdentifier || b.id}
          </MenuItem>
        ))}
      </TextField>
      {!result ? (
        <Typography>
          参照行・区間・式を確認してください。合算できません。
        </Typography>
      ) : (
        <>
          <Typography>
            選択範囲での計算結果 · <output>{result.value.display}</output>
          </Typography>
          <Typography variant="caption">
            試合ごとの件数と時間を合計してから式を計算します。各項目は計算に使った場面です。
          </Typography>
          {result.sources.map((source, index) => (
            <Stack
              key={index}
              direction="row"
              flexWrap="wrap"
              alignItems="center"
              gap={1}
            >
              <Typography>
                {source.title} · {source.display}
              </Typography>
              {source.inputs.map(
                (item, i) =>
                  item.count > 0 && (
                    <Button
                      key={i}
                      size="small"
                      disabled={!source.media}
                      aria-label={
                        source.title + ' の指標の入力' + (i + 1) + 'を再生'
                      }
                      onClick={() => {
                        const clips = result.evidence(index, i);
                        playAll(
                          clips
                            ? options.map((_, j) => (j === index ? clips : []))
                            : [],
                        );
                      }}
                    >
                      {i + 1} · {item.row ?? '全行'} ·{' '}
                      {source.media ? item.count + '件' : '集計のみ'}
                    </Button>
                  ),
              )}
            </Stack>
          ))}
          {result.sources[0].inputs.map((input, i) => {
            const total = result.sources.reduce(
              (n, s) => n + s.inputs[i].count,
              0,
            );
            return (
              <Button
                key={i}
                disabled={
                  !total ||
                  result.sources.some((s) => !s.media && s.inputs[i].count > 0)
                }
                onClick={() => {
                  const groups = result.sources.map((_, index) =>
                    result.evidence(index, i),
                  );
                  playAll(
                    groups.every((group) => group !== undefined) ? groups : [],
                  );
                }}
              >
                {i + 1} · {input.row ?? '全行'}
                {input.labels ? ' · ' + input.labels.left : ''} · {total}
                件を連続再生
              </Button>
            );
          })}
        </>
      )}
    </Stack>
  );
}
