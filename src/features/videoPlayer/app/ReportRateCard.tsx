import { rateRow, codeRow, type ReportCodes } from './reportCodeRows';
import { detached } from './useReportPackages';
import { ReportReturn } from './ReportReturn';
import { useMemo, useState, type ReactElement } from 'react';
import {
  Alert,
  Button,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import type {
  LabelRateDefinition,
  ReportCard,
} from '../../../types/settings/codeWindowReport';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../types/ipc/analysisWindow';
import {
  collectReportLabels,
  evaluateLabelRate,
  labelKey,
} from '../../../shared/codeWindowReport/labelRate';
import { sendTimelineWindowCommand } from './gateways/timelineWindowGateway';
import { ReportLabelPicker, labelName } from './ReportLabelPicker';
const percent = new Intl.NumberFormat('ja-JP', {
  style: 'percent',
  maximumFractionDigits: 1,
});

export function ReportRateCard({
  card,
  codes,
  source,
  edit,
  update,
  earlier,
  remove,
}: {
  card: ReportCard;
  codes?: ReportCodes;
  source: TimelineWindowSyncPayload;
  edit: boolean;
  update: (card: ReportCard) => void;
  earlier?: () => void;
  remove: () => void;
}): ReactElement {
  const [subset, setSubset] = useState<'numerator' | 'denominator'>(
    'numerator',
  );
  const rows = useMemo(
    () => [
      ...new Set([
        ...source.rows.map((r) => r.name),
        ...source.timeline.map((i) => i.actionName),
      ]),
    ],
    [source.rows, source.timeline],
  );
  const options = useMemo(
    () => collectReportLabels(source.timeline),
    [source.timeline],
  );
  const d = card.definition;
  const change = (patch: Partial<LabelRateDefinition>): void =>
    update({
      ...card,
      definition: { ...d, mappingConfirmed: undefined, ...patch },
    });
  const resolved = useMemo(
    () => rateRow(d, codes, source.teamNames),
    [d, codes, source.teamNames],
  );
  const result = useMemo(
    () =>
      resolved
        ? evaluateLabelRate(source.timeline, resolved, rows)
        : ({ state: 'unmapped', denominator: [], numerator: [] } as const),
    [source.timeline, resolved, rows],
  );
  const entries = result[subset];
  const act = (
    type: 'selection-change' | 'review-instances' | 'add-to-playlist',
    set = subset,
  ): void => {
    const ids = result[set].map((c) => c.id);
    if (
      !ids.length ||
      (type === 'review-instances' && ids.length > MAX_ANALYSIS_REVIEW_IDS)
    )
      return;
    if (detached(source)) {
      if (type === 'review-instances') source.preview(ids);
      return;
    }
    sendTimelineWindowCommand({
      type: 'report-evidence',
      documentId: source.documentId,
      source: source.frontTimelineName ?? '',
      ids,
      action:
        type === 'selection-change'
          ? 'select'
          : type === 'review-instances'
            ? 'play'
            : 'playlist',
    });
  };
  const rate =
    result.state === 'ready'
      ? percent.format(result.numerator.length / result.denominator.length)
      : '';
  return (
    <Stack
      component="section"
      aria-label={card.title || '成功率'}
      spacing={1}
      sx={{
        p: 1.5,
        border: 1,
        borderColor: 'divider',
        minWidth: 0,
        gridColumn: { xs: 'auto', sm: `span ${card.width}` },
      }}
    >
      <Typography variant="h6">{card.title || '成功率'}</Typography>
      {edit && (
        <>
          <TextField
            size="small"
            label="集計名"
            value={card.title}
            onChange={(e) => update({ ...card, title: e.target.value })}
          />
          <TextField
            select
            size="small"
            label="対象行"
            value={
              d.rowButtonId
                ? 'button:' + d.rowButtonId
                : d.row
                  ? 'row:' + d.row
                  : ''
            }
            onChange={({ target: { value } }) =>
              change(
                value.startsWith('button:')
                  ? { row: '', rowButtonId: value.slice(7) }
                  : { row: value.slice(4), rowButtonId: undefined },
              )
            }
          >
            <MenuItem value="">未割当</MenuItem>
            {d.rowButtonId && !codes?.has(d.rowButtonId) && (
              <MenuItem value={'button:' + d.rowButtonId} disabled>
                参照コードを確認できません
              </MenuItem>
            )}
            {Array.from(codes ?? []).map(([id, b]) => (
              <MenuItem key={'button:' + id} value={'button:' + id}>
                コード参照 · {codeRow(codes, id, source.teamNames) ?? b.name} ·{' '}
                {b.scriptIdentifier || id}
              </MenuItem>
            ))}
            {d.row && !rows.includes(d.row) && (
              <MenuItem value={'row:' + d.row}>{d.row}（未割当）</MenuItem>
            )}
            {rows.map((row) => (
              <MenuItem key={'row:' + row} value={'row:' + row}>
                {row}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label="分母の範囲"
            value={d.population}
            onChange={(e) =>
              change({
                population: e.target.value === 'row' ? 'row' : 'outcomes',
              })
            }
          >
            <MenuItem value="row">行の全場面</MenuItem>
            <MenuItem value="outcomes">指定した結果の場面</MenuItem>
          </TextField>
          {d.population === 'outcomes' && (
            <ReportLabelPicker
              title="分母の結果（いずれか）"
              value={d.eligible}
              options={options}
              change={(eligible) =>
                change({
                  eligible,
                  success: d.success.filter((l) =>
                    eligible.some((g) => labelKey(g) === labelKey(l)),
                  ),
                })
              }
            />
          )}
          <ReportLabelPicker
            title={
              d.population === 'row'
                ? '成功条件（すべて）'
                : '成功条件（いずれか）'
            }
            value={d.success}
            options={
              d.population === 'row'
                ? options
                : new Map(d.eligible.map((l) => [labelKey(l), l]))
            }
            change={(success) => change({ success })}
          />
          <Stack direction="row" flexWrap="wrap">
            <Button
              onClick={() =>
                update({ ...card, width: card.width === 2 ? 1 : 2 })
              }
            >
              {card.width === 2 ? '半幅にする' : '全幅にする'}
            </Button>
            <Button disabled={!earlier} onClick={earlier}>
              前へ移動
            </Button>
            <Button
              disabled={
                Boolean(d.mappingConfirmed) ||
                !resolved ||
                !rows.includes(resolved.row) ||
                !d.success.length ||
                (d.population === 'outcomes' && !d.eligible.length)
              }
              onClick={() => change({ mappingConfirmed: true })}
            >
              {d.mappingConfirmed
                ? '対応を確定済み'
                : 'この行とラベルの対応を確定'}
            </Button>
            <Button onClick={remove}>集計を外す</Button>
          </Stack>
        </>
      )}
      <Typography variant="body2">
        {resolved?.row ||
          (d.rowButtonId ? '参照コードを確認できません' : '行未設定')}{' '}
        · 分母{' '}
        {d.population === 'row'
          ? '行の全場面'
          : d.eligible.map(labelName).join(' または ') || '未設定'}{' '}
        · 分子{' '}
        {d.success
          .map(labelName)
          .join(d.population === 'row' ? ' かつ ' : ' または ') || '未設定'}
      </Typography>
      {result.state === 'empty' && (
        <Typography role="status">対象場面がありません（分母0件）</Typography>
      )}
      {result.state === 'unmapped' && (
        <Alert severity="info">
          このタイムラインにない行・ラベルがあります。「割当を編集」で対応を選んでください。
        </Alert>
      )}
      {result.state === 'unconfigured' && (
        <Alert severity="info">集計する行と条件が未設定です。</Alert>
      )}
      {result.state === 'ready' && (
        <>
          <Button
            disabled={
              (detached(source) && !source.playable) ||
              !result.numerator.length ||
              result.numerator.length > MAX_ANALYSIS_REVIEW_IDS
            }
            onClick={() => {
              setSubset('numerator');
              act('review-instances', 'numerator');
            }}
          >
            {rate}（{result.numerator.length} / {result.denominator.length}
            場面）
          </Button>
          <Stack direction="row" flexWrap="wrap">
            {(['numerator', 'denominator'] as const).map((which) => (
              <Button
                key={which}
                aria-pressed={subset === which}
                onClick={() => {
                  setSubset(which);
                  act('selection-change', which);
                }}
              >
                {which === 'numerator' ? '分子' : '分母'} {result[which].length}
                件
              </Button>
            ))}
          </Stack>
          <Stack direction="row" flexWrap="wrap">
            <Button
              disabled={
                (detached(source) && !source.playable) ||
                !entries.length ||
                entries.length > MAX_ANALYSIS_REVIEW_IDS
              }
              onClick={() => act('review-instances')}
            >
              選んだ場面を再生
            </Button>
            <Button
              disabled={detached(source) || !entries.length}
              onClick={() => act('add-to-playlist')}
            >
              プレイリストに追加
            </Button>
          </Stack>
          <ReportReturn
            key={subset}
            source={source}
            readScenes={() => entries}
            count={entries.length}
          />
        </>
      )}
    </Stack>
  );
}
