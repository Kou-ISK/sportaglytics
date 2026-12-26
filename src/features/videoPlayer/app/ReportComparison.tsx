import { CombinedChart } from './CombinedChart';
import { useMemo, useState, type ReactElement } from 'react';
import { Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import type { ChartSource } from '../components/Controls/domain/aggregateChart';
import { normalizeTimelineData } from '../../../utils/scTimelineConverter';
import { collectInstanceCounts } from '../components/Controls/domain/instanceCounts';
import type { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';

import { ReportPool } from './ReportPool';
import type { TimelineData } from '../../../types/timeline/core';

type Props = {
  preview: (index: number, items: TimelineData[]) => void;
  options: ChartSource[];
  scripted: ReturnType<typeof resolveRecordingLayout>;
  choice: number;
  select: (index: number) => void;
};

export function ReportComparison(props: Props): ReactElement {
  const [expanded, setExpanded] = useState(false);
  return (
    <Stack>
      <Button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? '試合別の件数を閉じる' : '試合別の件数を比較'}
      </Button>
      {expanded && (
        <>
          <ComparisonRows {...props} />
          <CombinedChart {...props} />
          <ReportPool
            options={props.options}
            cards={props.scripted.layout?.report?.cards ?? []}
            preview={props.preview}
          />
        </>
      )}
    </Stack>
  );
}

function ComparisonRows({
  options,
  scripted,
  choice,
  select,
}: Props): ReactElement {
  const [selected, setSelected] = useState('');
  // Evaluate independently. Team substitutions and row positions belong to
  // the document. Never concatenate IDs, pool time axes or sum percentages.
  const buttons = useMemo(
    () =>
      (scripted.layout?.buttons ?? []).filter((button) => {
        const status = scripted.statuses.get(button.id);
        const query =
          scripted.reportOnly?.get(button.id) ??
          (status?.status === 'resolved' && !scripted.unavailable.has(button.id)
            ? status.effects.instanceCount
            : undefined);
        return query && !query.tally && !query.labelRate;
      }),
    [scripted],
  );
  const button = buttons.find((item) => item.id === selected) ?? buttons[0];
  const id = button?.id;
  const rows = useMemo(() => {
    if (!button || !scripted.layout) return [];
    const single = {
      ...scripted,
      layout: { ...scripted.layout, buttons: [button] },
    };
    return options.map(({ pkg, t }) => {
      const [result] = collectInstanceCounts(
        single,
        t.document.instances.map((item) =>
          normalizeTimelineData(item, 'preserve'),
        ),
        { team1Name: pkg.teams[0] ?? '', team2Name: pkg.teams[1] ?? '' },
        true,
        t.document.rows,
      );
      return result && !result.issue ? result.count : undefined;
    });
  }, [scripted, options, button]);
  if (!id) return <Typography>比較できる場面件数の式がありません。</Typography>;
  return (
    <Stack role="group" aria-label="試合別の場面件数" spacing={1}>
      <TextField
        select
        size="small"
        label="比較する集計ボタン"
        value={id}
        onChange={(event) => setSelected(event.target.value)}
      >
        {buttons.map(({ id: key, name, scriptIdentifier }, i) => (
          <MenuItem key={key} value={key}>
            {i + 1} · {name || scriptIdentifier || key}
          </MenuItem>
        ))}
      </TextField>
      {rows.every((value) => value !== undefined) && (
        <Typography>
          全タイムライン合計{' '}
          {rows.reduce<number>((sum, value) => sum + (value ?? 0), 0)}件
        </Typography>
      )}
      {options.map(({ title }, index) => {
        const value = rows[index];
        return (
          <Button
            key={index}
            aria-pressed={index === choice}
            onClick={() => select(index)}
          >
            {title} · {value === undefined ? '判定不可' : value + '件'}
          </Button>
        );
      })}
    </Stack>
  );
}
