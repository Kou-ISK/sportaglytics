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

function labelOptions(entries: TimelineData[]): Map<string, string> {
  const labels = new Map<string, string>();
  for (const entry of entries)
    for (const label of getLabelsFromTimelineData(entry))
      labels.set(
        labelKey(label),
        label.group ? `${label.group} / ${label.name}` : label.name,
      );
  return labels;
}

function LabelSelect({
  id,
  title,
  options,
  value,
  onChange,
  disabled,
}: {
  id: string;
  title: string;
  options: Map<string, string>;
  value: string[];
  onChange: (keys: string[]) => void;
  disabled?: boolean;
}) {
  return (
    <FormControl size="small" disabled={disabled}>
      <InputLabel id={id}>{title}</InputLabel>
      <Select<string[]>
        multiple
        labelId={id}
        label={title}
        value={value}
        renderValue={(keys) =>
          keys
            .map((key) => options.get(key) ?? '現在の対象にないラベル')
            .join('、')
        }
        onChange={(event) => {
          if (Array.isArray(event.target.value)) onChange(event.target.value);
        }}
      >
        {[...options].map(([key, name]) => (
          <MenuItem key={key} value={key}>
            {name}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}

export function LabelRateReport({
  timeline,
  onReview,
  onCreatePlaylist,
}: Props) {
  const [row, setRow] = useState('');
  const [conditions, setConditions] = useState<string[]>([]);
  const [useOutcomes, setUseOutcomes] = useState(false);
  const [eligible, setEligible] = useState<string[]>([]);
  const [wins, setWins] = useState<string[]>([]);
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
  const options = useMemo(() => labelOptions(population), [population]);
  const allOptions = useMemo(
    () => (useOutcomes ? labelOptions(timeline) : new Map<string, string>()),
    [useOutcomes, timeline],
  );
  const eligibleOptions = useMemo(
    () => new Map([...allOptions].filter(([key]) => eligible.includes(key))),
    [allOptions, eligible],
  );
  const validConditions = useOutcomes
    ? eligible.length > 0 &&
      wins.length > 0 &&
      eligible.every((key) => allOptions.has(key)) &&
      wins.every((key) => eligibleOptions.has(key))
    : conditions.length > 0 && conditions.every((key) => options.has(key));
  const { denominator, matches } = useMemo(() => {
    const matches: TimelineData[] = [];
    let denominator = 0;
    const allowed = new Set(eligible);
    const positive = new Set(wins);
    for (const entry of population) {
      const keys = getLabelsFromTimelineData(entry).map(labelKey);
      if (useOutcomes && !keys.some((key) => allowed.has(key))) continue;
      denominator++;
      if (
        useOutcomes
          ? keys.some((key) => positive.has(key))
          : conditions.length && conditions.every((key) => keys.includes(key))
      )
        matches.push(entry);
    }
    return { denominator, matches };
  }, [population, useOutcomes, eligible, wins, conditions]);
  const available = validConditions && matches.length > 0;
  const save = async () => {
    if (!available || !onCreatePlaylist || saving) return;
    setSaving(true);
    try {
      await onCreatePlaylist({
        name: [
          row,
          ...(useOutcomes
            ? wins.map((key) => allOptions.get(key))
            : conditions.map((key) => options.get(key))),
        ].join(' · '),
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
      <FormControl size="small" disabled={!row}>
        <InputLabel id="report-population">分母の範囲</InputLabel>
        <Select
          labelId="report-population"
          label="分母の範囲"
          value={useOutcomes ? 'outcomes' : 'row'}
          onChange={(event) => {
            setUseOutcomes(event.target.value === 'outcomes');
            setStatus('');
          }}
        >
          <MenuItem value="row">行の全場面</MenuItem>
          <MenuItem value="outcomes">指定した結果の場面</MenuItem>
        </Select>
      </FormControl>
      {useOutcomes ? (
        <>
          <LabelSelect
            id="report-eligible"
            title="分母に含める結果（いずれか）"
            value={eligible}
            options={allOptions}
            onChange={(keys) => {
              setEligible(keys);
              setWins((previous) =>
                previous.filter((key) => keys.includes(key)),
              );
              setStatus('');
            }}
          />
          <LabelSelect
            id="report-positive"
            title="成功とする結果（いずれか）"
            value={wins}
            disabled={!eligible.length}
            options={eligibleOptions}
            onChange={(keys) => {
              setWins(keys);
              setStatus('');
            }}
          />
        </>
      ) : (
        <LabelSelect
          id="report-labels"
          title="成功条件（すべてのラベル）"
          value={conditions}
          disabled={!population.length}
          options={options}
          onChange={(keys) => {
            setConditions(keys);
            setStatus('');
          }}
        />
      )}
      <Typography role="status">
        {rows.includes(row) && validConditions
          ? denominator
            ? `成功率 ${new Intl.NumberFormat('ja-JP', { style: 'percent', maximumFractionDigits: 1 }).format(matches.length / denominator)}（${matches.length} / ${denominator}場面）`
            : '対象となる場面はありません（分母0件）。'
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
