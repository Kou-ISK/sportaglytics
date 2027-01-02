import { rateRow, type ReportCodes } from './reportCodeRows';
import { useMemo, useState } from 'react';
import { Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { evaluateLabelRate } from '../../../shared/codeWindowReport/labelRate';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../types/ipc/analysisWindow';
import {
  scopedScenes,
  type ChartSource as Source,
} from '../components/Controls/domain/aggregateChart';
import type { ReportCard } from '../../../types/settings/codeWindowReport';
import type { TimelineData } from '../../../types/timeline/core';

import { ReportChart } from './ReportChart';

const percent = new Intl.NumberFormat('ja-JP', {
  style: 'percent',
  maximumFractionDigits: 1,
});
export function poolRates(
  options: Source[],
  card: ReportCard,
  codes?: ReportCodes,
) {
  // The option owns its package and timeline. Never join by title, row position,
  // or instance ID across two documents, including inside the same package.
  const rows = options.map(({ pkg, t, title }, index) => {
    const items = scopedScenes({ pkg, t, title });
    const definition = rateRow(card.definition, codes, pkg.teams);
    if (!items || !definition) return;
    const result = evaluateLabelRate(
      items,
      definition,
      t.document.rows.map((r) => r.name),
    );
    if (result.state === 'unconfigured' || result.state === 'unmapped') return;
    return {
      title: card.definition.rowButtonId
        ? title + ' · ' + definition.row
        : title,
      index,
      playable: !!pkg.angles.length,
      ...result,
    };
  });
  if (rows.some((row) => !row)) return;
  const resolved = rows.filter((row) => !!row);
  const hits = resolved.reduce((n, row) => n + row.numerator.length, 0);
  const total = resolved.reduce((n, row) => n + row.denominator.length, 0);
  return { hits, total, rows: resolved };
}

export function ReportPool({
  playAll,
  cards,
  codes,
  options,
  preview,
}: {
  playAll?: import('../components/Controls/domain/reportReel').PlaySelection;
  cards: ReportCard[];
  codes?: ReportCodes;
  options: Source[];
  preview: (index: number, items: TimelineData[]) => void;
}) {
  const [selected, setSelected] = useState('');
  const card = cards.find((c) => c.id === selected) ?? cards[0];
  const result = useMemo(
    () => card && poolRates(options, card, codes),
    [options, card, codes],
  );
  if (!card) return null;
  const rows = result?.rows.filter((row) => row.denominator.length > 0) ?? [];
  const playable = (row: (typeof rows)[number], items: TimelineData[]) =>
    row.playable && items.length > 0 && items.length <= MAX_ANALYSIS_REVIEW_IDS;
  return (
    <Stack role="group" aria-label="タイムライン別の割合" spacing={1}>
      <TextField
        select
        label="合算する割合"
        size="small"
        value={card.id}
        onChange={(e) => setSelected(e.target.value)}
      >
        {cards.map((c, i) => (
          <MenuItem key={c.id} value={c.id}>
            {i + 1} · {c.title || c.definition.row}
          </MenuItem>
        ))}
      </TextField>
      {!result ? (
        <Typography>
          行・ラベルまたは場面を特定できない参照先があるため合算できません。
        </Typography>
      ) : !result.total ? (
        <Typography>分母なし</Typography>
      ) : (
        <>
          <Typography>
            選択した全タイムライン合計 {result.hits}/{result.total} ·{' '}
            {percent.format(result.hits / result.total)}
          </Typography>
          <Typography variant="caption">
            同じ試合の別タイムラインも個別に数えます。分母が0件の系列はグラフに表示しません。
          </Typography>
          {playAll && (
            <Stack direction="row">
              <Button
                disabled={!result.hits}
                onClick={() => playAll(result.rows.map((r) => r.numerator))}
              >
                分子を連続再生
              </Button>
              <Button
                onClick={() => playAll(result.rows.map((r) => r.denominator))}
              >
                分母を連続再生
              </Button>
            </Stack>
          )}
          <ReportChart
            points={rows.map((row) => {
              const ratio = row.numerator.length / row.denominator.length;
              return {
                name:
                  row.title +
                  ' · ' +
                  row.numerator.length +
                  '/' +
                  row.denominator.length,
                value: ratio * 100,
                display: percent.format(ratio),
                fill: '#3574ad',
              };
            })}
            linked={rows.map((row) => playable(row, row.numerator))}
            onPlay={(i) => {
              const row = rows[i];
              if (row && playable(row, row.numerator))
                preview(row.index, row.numerator);
            }}
          />
          {rows.map((row) => (
            <Button
              key={row.index}
              disabled={!playable(row, row.denominator)}
              onClick={() => preview(row.index, row.denominator)}
            >
              {row.title} の分母を再生
            </Button>
          ))}
        </>
      )}
    </Stack>
  );
}
