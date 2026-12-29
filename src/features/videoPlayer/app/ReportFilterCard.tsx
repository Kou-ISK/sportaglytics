import { useState, type ReactElement } from 'react';
import { Stack, Button, Typography } from '@mui/material';
import type { ReportFilter } from '../../../shared/codeWindowScript/reportFilter';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import { filterEvidence } from '../components/Controls/domain/reportFilters';
import { ReportEvidence } from './InstanceCountReport';

export function ReportFilterCard({
  buttonId,
  filter,
  source,
}: {
  buttonId: string;
  filter: ReportFilter;
  source: TimelineWindowSyncPayload;
}): ReactElement {
  const [selected, select] = useState('');
  const result = filterEvidence(buttonId, filter, selected, source.timeline);
  const name = 'ラベル絞り込み · ' + filter.row;
  return (
    <Stack
      component="section"
      aria-label={name}
      spacing={1}
      sx={{
        p: 1.5,
        border: 1,
        borderColor: 'divider',
        minWidth: 0,
        overflowWrap: 'anywhere',
      }}
    >
      <Typography variant="subtitle2">{name}</Typography>
      <Typography variant="caption">
        Report 専用 · 記録中のボタン状態には影響しません
      </Typography>
      <FilterChoices filter={filter} selected={selected} select={select} />
      {result ? (
        <Stack key={selected} spacing={1}>
          <Typography component="output">
            {result.row.name} · {result.occurrences}回
          </Typography>
          <ReportEvidence result={result.row} source={source} />
          <details>
            <summary>SHOW · 全行の該当映像</summary>
            <ReportEvidence result={result.movie} source={source} />
          </details>
        </Stack>
      ) : (
        <Typography>確認するラベルを選んでください。</Typography>
      )}
    </Stack>
  );
}

export function FilterChoices({
  filter,
  selected,
  select,
}: {
  filter: ReportFilter;
  selected: string;
  select: (id: string) => void;
}) {
  return (
    <Stack direction="row" flexWrap="wrap" gap={1}>
      {filter.choices.map(({ id, label }) => (
        <Button
          key={id}
          aria-pressed={selected === id}
          variant={selected === id ? 'contained' : 'outlined'}
          onClick={() => select(selected === id ? '' : id)}
        >
          {label}
        </Button>
      ))}
    </Stack>
  );
}
