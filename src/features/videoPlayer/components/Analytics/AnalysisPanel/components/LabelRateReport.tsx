import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Typography,
} from '@mui/material';
import type { TimelineData } from '../../../../../../types/timeline/core';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../../../../types/ipc/analysisWindow';
import type { PlaylistItem } from '../../../../../../types/playlist/core';
import { getLabelsFromTimelineData } from '../../../../../../utils/labelExtractors';
import { buildAnalysisPlaylistItems } from '../utils/analysisPlaylistItems';

interface Props {
  timeline: TimelineData[];
  onReview?: (items: TimelineData[]) => void;
  onCreatePlaylist?: (payload: {
    name: string;
    items: PlaylistItem[];
  }) => Promise<void> | void;
}

const labelKey = (label: { group?: string; name: string }) =>
  JSON.stringify([label.group ?? '', label.name]);

export function LabelRateReport({
  timeline,
  onReview,
  onCreatePlaylist,
}: Props) {
  const [row, setRow] = useState('');
  const [conditions, setConditions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const rows = useMemo(
    () => [...new Set(timeline.map((entry) => entry.actionName))],
    [timeline],
  );
  const population = useMemo(
    () => timeline.filter((entry) => entry.actionName === row),
    [timeline, row],
  );
  const options = useMemo(() => {
    const labels = new Map<string, string>();
    for (const entry of population)
      for (const label of getLabelsFromTimelineData(entry))
        labels.set(
          labelKey(label),
          label.group ? `${label.group} / ${label.name}` : label.name,
        );
    return labels;
  }, [population]);
  const matches = useMemo(
    () =>
      conditions.length
        ? population.filter((entry) => {
            const labels = new Set(
              getLabelsFromTimelineData(entry).map(labelKey),
            );
            return conditions.every((condition) => labels.has(condition));
          })
        : [],
    [population, conditions],
  );
  const validConditions =
    conditions.length > 0 && conditions.every((key) => options.has(key));
  const available = validConditions && matches.length > 0;
  const save = async () => {
    if (!available || !onCreatePlaylist || saving) return;
    setSaving(true);
    try {
      await onCreatePlaylist({
        name: [row, ...conditions.map((key) => options.get(key))].join(' · '),
        items: buildAnalysisPlaylistItems(matches),
      });
      setStatus('該当クリップをプレイリストに送信しました。');
    } catch {
      setStatus('プレイリストを作成できませんでした。再試行してください。');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      <FormControl size="small">
        <InputLabel id="report-row">集計する行</InputLabel>
        <Select
          labelId="report-row"
          label="集計する行"
          value={rows.includes(row) ? row : ''}
          onChange={(event) => {
            setRow(event.target.value);
            setConditions([]);
            setStatus('');
          }}
        >
          {rows.map((name) => (
            <MenuItem key={name} value={name}>
              {name}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
      <FormControl size="small" disabled={!population.length}>
        <InputLabel id="report-labels">成功条件（すべてのラベル）</InputLabel>
        <Select<string[]>
          multiple
          labelId="report-labels"
          label="成功条件（すべてのラベル）"
          value={conditions}
          renderValue={(keys) =>
            keys
              .map((key) => options.get(key) ?? '現在の行にないラベル')
              .join('、')
          }
          onChange={(event) => {
            if (Array.isArray(event.target.value))
              setConditions(event.target.value);
            setStatus('');
          }}
        >
          {[...options].map(([key, label]) => (
            <MenuItem key={key} value={key}>
              {label}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
      <Typography role="status">
        {population.length && validConditions
          ? `成功率 ${new Intl.NumberFormat('ja-JP', { style: 'percent', maximumFractionDigits: 1 }).format(matches.length / population.length)}（${matches.length} / ${population.length}場面）`
          : '集計する行と成功条件を選んでください。'}
      </Typography>
      {matches.length > MAX_ANALYSIS_REVIEW_IDS && (
        <Alert severity="info">
          一度に再生できるのは {MAX_ANALYSIS_REVIEW_IDS.toLocaleString('ja-JP')}{' '}
          場面までです。成功条件を追加して絞り込んでください。
        </Alert>
      )}
      <Stack direction="row" spacing={1}>
        <Button
          disabled={
            !available || !onReview || matches.length > MAX_ANALYSIS_REVIEW_IDS
          }
          onClick={() => onReview?.(matches)}
        >
          該当クリップを再生
        </Button>
        <Button
          disabled={!available || !onCreatePlaylist || saving}
          onClick={() => void save()}
        >
          該当クリップをプレイリストに追加
        </Button>
      </Stack>
      {status && <Alert severity="info">{status}</Alert>}
    </Stack>
  );
}
