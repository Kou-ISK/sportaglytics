import { useMemo, useState } from 'react';
import { Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import type { ChartSource } from '../components/Controls/domain/aggregateChart';
import type { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';
import type { PlaySelection } from '../components/Controls/domain/reportReel';
import {
  selectionsForSources,
  selectablePrograms,
} from '../components/Controls/domain/reportSelectionPool';
import { FilterChoices } from './ReportFilterCard';

type Props = {
  options: ChartSource[];
  scripted: ReturnType<typeof resolveRecordingLayout>;
  playAll: PlaySelection;
};

export function PooledSelections(props: Props) {
  const [selected, select] = useState('');
  const { scripted } = props;
  const buttons = selectablePrograms(scripted);
  const button = buttons.find((item) => item.id === selected) ?? buttons[0];
  if (!button) return null;
  return (
    <Stack role="group" aria-label="試合別の条件抽出" spacing={1}>
      <TextField
        select
        size="small"
        label="試合ごとに適用する条件"
        value={button.id}
        onChange={(event) => select(event.target.value)}
      >
        {buttons.map(({ id, name, scriptIdentifier }, i) => (
          <MenuItem key={id} value={id}>
            {i + 1} · {name || scriptIdentifier || id}
          </MenuItem>
        ))}
      </TextField>
      <SelectionResults
        {...props}
        buttonId={button.id}
        key={JSON.stringify([
          scripted.layout?.id,
          button.id,
          scripted.filters?.get(button.id),
        ])}
      />
    </Stack>
  );
}

function SelectionResults({
  scripted,
  options,
  playAll,
  buttonId,
}: Props & { buttonId: string }) {
  const filter = scripted.filters?.get(buttonId);
  const [choice, select] = useState('');
  const results = useMemo(
    () =>
      filter && !choice
        ? []
        : selectionsForSources(scripted, buttonId, choice, options),
    [buttonId, choice, filter, options, scripted],
  );
  if (!results)
    return (
      <Typography role="alert">
        FROM の対象を特定できません。各試合で指定のタイムライン（ALL
        は全件）を選択し、名前やラベルの重複と区間を確認してください。
      </Typography>
    );
  const rows = results;
  const complete =
    rows.length > 0 && rows.every((row) => row !== undefined)
      ? rows
      : undefined;
  const description = rows.find((row) => !!row)?.description;
  const size = complete?.reduce((sum, row) => sum + row.items.length, 0);
  const all = complete?.reduce((sum, row) => sum + (row.movie?.length ?? 0), 0);
  const occurrences = complete?.reduce(
    (sum, row) => sum + (row.occurrences ?? 0),
    0,
  );
  const totalLabels = complete?.every(
    (row) => row.numericOccurrences !== undefined,
  )
    ? complete.reduce((sum, row) => sum + (row.numericOccurrences ?? 0), 0)
    : undefined;
  const playable = (index: number) =>
    options[index].pkg.angles.length > 0 &&
    rows[index]?.items.every((item) => item.endTime > item.startTime);
  return (
    <>
      {filter && (
        <FilterChoices filter={filter} selected={choice} select={select} />
      )}
      {filter && !choice && (
        <Typography>確認するラベルを選んでください。</Typography>
      )}
      {description && <Typography>{description}</Typography>}
      {rows.map(
        (row, index) =>
          !row?.excluded && (
            <Stack key={index} direction="row" alignItems="center" gap={1}>
              <Typography>
                {options[index].title} · {row?.display ?? '判定不可'}
              </Typography>
              {row && row.items.length > 0 && (
                <Button
                  size="small"
                  disabled={!playable(index)}
                  aria-label={
                    options[index].title +
                    ' の抽出結果 ' +
                    row.items.length +
                    '件を再生'
                  }
                  onClick={() =>
                    playAll(
                      options.map((_, i) => (i === index ? row.items : [])),
                    )
                  }
                >
                  {playable(index) ? row.items.length + '件を再生' : '集計のみ'}
                </Button>
              )}
            </Stack>
          ),
      )}
      {complete ? (
        <>
          {totalLabels !== undefined && (
            <Typography>数値ラベルの延べ件数 {totalLabels}件</Typography>
          )}
          <Typography component="output">
            {filter
              ? '指定行 ' +
                occurrences +
                '回 / ' +
                size +
                '件 · 全行 ' +
                all +
                '件'
              : '根拠となる場面 ' + size + '件'}
          </Typography>
          {!!size && (
            <Button
              disabled={complete.some(
                (row, i) => row.items.length && !playable(i),
              )}
              onClick={() => playAll(complete.map((row) => row.items))}
            >
              {filter ? '指定行の場面を連続再生' : '抽出した場面を連続再生'}
            </Button>
          )}
          {filter && !!all && (
            <Button
              onClick={() => playAll(complete.map((row) => row.movie ?? []))}
            >
              全行の該当映像を連続再生
            </Button>
          )}
        </>
      ) : (
        rows.length > 0 && (
          <Typography>
            対象行や時刻を確認できないため合算できません。
          </Typography>
        )
      )}
    </>
  );
}
