import { codeRow, type ReportCodes } from './reportCodeRows';
import { ReportPlaylist } from './ReportPlaylist';
import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  FormControlLabel,
  Stack,
  TextField,
  MenuItem,
  Typography,
} from '@mui/material';
import type { TimelineData } from '../../../types/timeline/core';
import { MAX_FIND_QUERY, type FindTerm } from '../../../types/ipc/findDraft';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../types/ipc/analysisWindow';
import {
  scopedScenes,
  type ChartSource,
} from '../components/Controls/domain/aggregateChart';
import type { PlaySelection } from '../components/Controls/domain/reportReel';
import { LabelConditions } from '../components/Timeline/VisualTimeline/review/LabelConditions';
import { formatTimelineTime } from '../components/Timeline/VisualTimeline/domain/formatTimelineTime';
import {
  availableLabels,
  searchTimeline,
} from '../components/Timeline/VisualTimeline/review/timelineReviewSearch';

type Props = {
  codes?: ReportCodes;
  options: ChartSource[];
  playAll: PlaySelection;
};
type TransferState = {
  pending: boolean;
  onPending: (pending: boolean) => void;
};
const pageSize = 20;

// A source change invalidates even a same-named, byte-identical-looking hit.
// Never send a detached ID through the front Timeline's edit or Playlist IPC.
export function ReportFind({ options, playAll, codes }: Props) {
  const [pending, setPending] = useState(false);
  const [scope, open] = useState<ChartSource[]>();
  const expanded =
    !!scope &&
    scope.length === options.length &&
    scope.every((source, index) => source === options[index]);
  if (scope && !expanded) open(undefined);
  return (
    <>
      <Button
        disabled={pending}
        aria-expanded={expanded}
        onClick={() => open(expanded ? undefined : options)}
      >
        {expanded ? '試合横断検索を閉じる' : '選択した試合を検索'}
      </Button>
      {expanded && (
        <Search
          pending={pending}
          onPending={setPending}
          codes={codes}
          options={scope}
          playAll={playAll}
        />
      )}
    </>
  );
}

function Search({ options, playAll, codes, ...transfer }: Props & TransferState) {
  const sources = useMemo(() => options.map(scopedScenes), [options]);
  if (!sources.length || !sources.every((items) => !!items))
    return (
      <Alert severity="warning">
        対象区間の識別子と時刻を確認できません。参照先を選び直してください。
      </Alert>
    );
  return (
    <Results
      codes={codes}
      options={options}
      playAll={playAll}
      sources={sources}
      {...transfer}
    />
  );
}

function Results({
  options,
  playAll,
  sources,
  codes,
  pending,
  onPending,
}: Props & TransferState & { sources: TimelineData[][] }) {
  const [code, setCode] = useState('');
  const resolved = useMemo(
    () => code && options.map(({ pkg }) => codeRow(codes, code, pkg.teams)),
    [code, codes, options],
  );
  const unavailable = !!resolved && resolved.some((name) => !name);
  const [row, setRow] = useState('');
  const [query, setQuery] = useState('');
  const [clauses, setClauses] = useState<FindTerm[][]>([]);
  const [page, setPage] = useState(0);
  // Scoped scene objects (not bare IDs) survive filter and page changes.
  const [picked, pick] = useState(new Set<TimelineData>());
  const [labelQuery, setLabelQuery] = useState('');
  const vocabulary = useMemo(() => availableLabels(sources.flat()), [sources]);
  const choices = useMemo(() => {
    const term = labelQuery.toLocaleLowerCase().trim();
    return vocabulary
      .filter((label) =>
        (label.group + ' / ' + label.name).toLocaleLowerCase().includes(term),
      )
      .slice(0, 201);
  }, [vocabulary, labelQuery]);
  const hits = useMemo(
    () =>
      sources.map((items, index) => {
        if (unavailable) return [];
        const target = resolved ? resolved[index] : row;
        return searchTimeline(
          target ? items.filter((item) => item.actionName === target) : items,
          query,
          clauses,
        );
      }),
    [sources, query, row, clauses, resolved, unavailable],
  );
  const total = hits.reduce((sum, items) => sum + items.length, 0);
  const onPage = page * pageSize;
  const selected = useMemo(
    () => sources.map((items) => items.filter((item) => picked.has(item))),
    [sources, picked],
  );
  const missing = hits.some(
    (items, i) =>
      items.length > 0 &&
      (!options[i].pkg.angles.length ||
        items.some((item) => item.startTime >= item.endTime)),
  );
  let offset = 0;
  return (
    <Stack role="group" aria-label="試合横断検索" spacing={1}>
      <Typography variant="caption">
        選択中のタイムラインを検索します。チェックは検索条件を変えても残り、検索を閉じるか参照先を変えると消えます。
      </Typography>
      {codes?.size || code ? (
        <TextField
          select
          size="small"
          label="行の参照元"
          value={code}
          onChange={({ target }) => {
            setCode(target.value);
            setRow('');
            setPage(0);
          }}
        >
          <MenuItem value="">行名を指定</MenuItem>
          {code && !codes?.has(code) && (
            <MenuItem disabled value={code}>
              参照コードなし
            </MenuItem>
          )}
          {Array.from(codes ?? []).map(([id, b]) => (
            <MenuItem key={id} value={id}>
              {b.name} · {b.scriptIdentifier || id}
            </MenuItem>
          ))}
        </TextField>
      ) : null}
      {unavailable && (
        <Alert severity="warning">
          チーム名または参照コードを特定できない試合があるため、検索できません。
        </Alert>
      )}
      <TextField
        size="small"
        disabled={!!code}
        label="行名（完全一致）"
        value={row}
        onChange={(event) => {
          setPage(0);
          setRow(event.target.value);
        }}
      />
      <TextField
        size="small"
        label="行名・ラベル・ノートを検索"
        value={query}
        inputProps={{ maxLength: MAX_FIND_QUERY }}
        onChange={(event) => {
          setPage(0);
          setQuery(event.target.value);
        }}
      />
      {vocabulary.length > 200 && (
        <TextField
          size="small"
          label="ラベル候補を検索"
          value={labelQuery}
          helperText={
            choices.length > 200
              ? '候補は先頭200件を表示しています。グループ名や値で絞り込めます。'
              : undefined
          }
          onChange={(event) => setLabelQuery(event.target.value)}
        />
      )}
      <LabelConditions
        options={choices.slice(0, 200)}
        clauses={clauses}
        onChange={(next) => {
          setPage(0);
          setClauses(next);
        }}
      />
      <Typography role="status">
        {unavailable ? '検索不可' : '一致 ' + total + '件'} · チェック済み {picked.size}件
      </Typography>
      <Stack direction="row" flexWrap="wrap">
        <Button
          onClick={() => {
            setRow('');
            setCode('');
            setLabelQuery('');
            setQuery('');
            setClauses([]);
            setPage(0);
          }}
        >
          条件を消去
        </Button>
        <Button
          disabled={pending || missing || !total || total > MAX_ANALYSIS_REVIEW_IDS}
          onClick={() => playAll(hits)}
        >
          検索結果を連続再生
        </Button>
        <Button disabled={pending || !picked.size} onClick={() => playAll(selected)}>
          チェックした場面を連続再生
        </Button>
        <ReportPlaylist options={options} selected={selected} onPending={onPending} />
        <Button disabled={pending || !picked.size} onClick={() => pick(new Set())}>
          チェックを解除
        </Button>
      </Stack>
      {missing && (
        <Typography>
          映像または再生時間のない場面を含みます。個別にチェックして再生してください。
        </Typography>
      )}
      {total > MAX_ANALYSIS_REVIEW_IDS && (
        <Typography>再生する場面を絞り込んでください。</Typography>
      )}
      {hits.map((items, i) => {
        const from = onPage - offset;
        offset += items.length;
        const title = options[i].title;
        const media = options[i].pkg.angles.length > 0;
        return (
          <Stack key={i} role="group" aria-label={title + ' の検索結果'}>
            <Typography variant="subtitle2">
              {title}
              {resolved && resolved[i] ? ' · ' + resolved[i] : ''} ·{' '}
              {unavailable ? '検索不可' : items.length + '件'}{media ? '' : '（集計のみ）'}
            </Typography>
            {items
              .slice(Math.max(0, from), Math.max(0, from + pageSize))
              .map((item) => {
                const time =
                  formatTimelineTime(item.startTime) +
                  ' – ' +
                  formatTimelineTime(item.endTime);
                const checked = picked.has(item);
                const playable = media && item.endTime > item.startTime;
                return (
                  <Stack
                    key={item.id}
                    spacing={0.5}
                    sx={{ overflowWrap: 'anywhere' }}
                  >
                    <FormControlLabel
                      label={item.actionName + ' · ' + time}
                      control={
                        <Checkbox
                          checked={checked}
                          disabled={
                            pending ||
                            !playable ||
                            (!checked && picked.size >= MAX_ANALYSIS_REVIEW_IDS)
                          }
                          onChange={() =>
                            pick((old) => {
                              if (pending) return old;
                              const next = new Set(old);
                              if (next.has(item)) next.delete(item);
                              else next.add(item);
                              return next;
                            })
                          }
                        />
                      }
                    />
                    {!!item.memo && (
                      <Typography variant="body2">{item.memo}</Typography>
                    )}
                    <Typography variant="caption">
                      {item.labels
                        ?.map((l) =>
                          [l.group, l.name].filter(Boolean).join(' / '),
                        )
                        .join(' · ')}
                    </Typography>
                    <Button
                      disabled={pending || !playable}
                      onClick={() =>
                        playAll(sources.map((_, j) => (i === j ? [item] : [])))
                      }
                    >
                      この場面を再生
                    </Button>
                  </Stack>
                );
              })}
          </Stack>
        );
      })}
      {total > pageSize && (
        <Stack direction="row">
          <Button disabled={!page} onClick={() => setPage(page - 1)}>
            前の検索結果
          </Button>
          <Typography>
            {page + 1} / {Math.ceil(total / pageSize)}
          </Typography>
          <Button
            disabled={onPage + pageSize >= total}
            onClick={() => setPage(page + 1)}
          >
            次の検索結果
          </Button>
        </Stack>
      )}
    </Stack>
  );
}
