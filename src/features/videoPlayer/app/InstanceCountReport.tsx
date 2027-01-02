import { limitDescription } from '../../../shared/codeWindowScript/selectionLimit';
import {detached} from './useReportPackages';
import {
  labelPercent,
  measureLabels,
} from '../components/Controls/domain/measureLabels';
import { ReportReturn } from './ReportReturn';
import { Button, Stack, Typography } from '@mui/material';
import type { ReactElement } from 'react';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../types/ipc/analysisWindow';
import {
  matchesCount,
  type CountResult,
} from '../components/Controls/domain/instanceCounts';
import { sendTimelineWindowCommand } from './gateways/timelineWindowGateway';

/** Evidence is a user action in Report, never an instruction from the file. */
export function InstanceCountReport({
  result,
  source,
}: {
  result: CountResult;
  source: TimelineWindowSyncPayload;
}): ReactElement {
  return (
    <Stack
      component="section"
      aria-label={result.name}
      spacing={1}
      sx={{
        p: 1.5,
        border: 1,
        borderColor: 'divider',
        minWidth: 0,
        overflowWrap: 'anywhere',
      }}
    >
      <Typography variant="subtitle2">{result.name}</Typography>
      {result.labelRateBase !== undefined &&
        result.occurrences !== undefined && (
          <>
            <Typography component="output">
              {labelPercent(result.occurrences, result.labelRateBase)}
            </Typography>
            <details aria-label="分母の根拠">
              <summary>分母 · この行の全{result.labelRateBase}場面</summary>
              <ReportEvidence
                source={source}
                result={{
                  buttonId: result.buttonId,
                  name: result.name,
                  row: result.row,
                  count: result.labelRateBase,
                }}
              />
            </details>
          </>
        )}
      {result.outputColor && result.comparison && (
        <>
          <Typography component="output" sx={{ color: result.outputColor }}>
            {result.count}
          </Typography>
          <details>
            <summary>
              比較したラベル「{result.comparison.name}」 ·{' '}
              {result.comparison.count}件
            </summary>
            <ReportEvidence
              source={source}
              result={{
                buttonId: result.buttonId,
                name: result.name,
                row: result.row,
                exclude: result.exclude,
                group: result.group,
                labels: { ...result.labels, left: result.comparison.name },
                count: result.comparison.count,
              }}
            />
          </details>
        </>
      )}
      {result.movieSelection && (
        <details>
          <summary>映像の対象 · 全行「{result.movieSelection.name}」 {result.movieSelection.count}件</summary>
          <ReportEvidence result={result.movieSelection} source={source} />
        </details>
      )}
      {result.labelRateBase === undefined ? (
        <ReportEvidence result={result} source={source} />
      ) : (
        <Stack role="group" aria-label="分子の根拠">
          <Typography variant="subtitle2">分子 · ラベルの延べ件数</Typography>
          <Typography variant="caption">
            同じ場面に複数ある場合も、再生とプレイリスト追加は場面ごとに1回です。
          </Typography>
          <ReportEvidence result={result} source={source} />
        </Stack>
      )}
    </Stack>
  );
}

export function ReportEvidence({
  preview = false,
  limited,
  result,
  source,
}: {
  result: CountResult;
  source: TimelineWindowSyncPayload;
  preview?: boolean;
  limited?: TimelineWindowSyncPayload['timeline'];
}): ReactElement {
  const tally = result.tally;
  const readScenes = () => {
    if (limited) return limited;
    const matches = source.timeline.filter((item) =>
      matchesCount(item, result),
    );
    return tally ? measureLabels(matches, tally, true).evidence : matches;
  };
  const send = (action: 'play' | 'playlist') =>
    sendEvidence(source, result.count, readScenes(), action);
  const labels = result.labels;
  const frequency = labels && !labels.operator ? labels.frequency : undefined;
  const qualifier = frequency && (
    (frequency.comparison === '=' ? 'がちょうど' + frequency.times + '回' :
      'が' + frequency.times + (frequency.comparison === '<' ? '回未満' : '回以上')) +
    (frequency.requires ? 'かつ「' + frequency.requires + '」がある' : 'の') + '区間'
  );
  const row = result.rowPosition
    ? `行番号 ${result.rowPosition.comparison} ${result.rowPosition.position}` :
    result.row === undefined
      ? 'すべての行'
      : '行「' + result.row + '」' + (result.exclude ? 'を除く' : '');
  if (result.issue)
    return <Typography role="status">算出不可 · {result.issue}</Typography>;
  if (result.displayOnly)
    return (
      <Stack>
        {tally?.kind === 'occurrences' && result.occurrences !== undefined ? (
          <>
            <Typography component="output">
              {row} · {tally.name ? 'ラベル「' + tally.name + '」' : '全ラベル'} · 延べ{result.occurrences}件
            </Typography>
            <Typography>該当する区間は{result.count}件</Typography>
            {tally.limit && (
              <Typography>{tally.limit.offset<0 || tally.limit.take<0 ? limitDescription(tally.limit)
                : '開始順で'+tally.limit.offset+'区間を除いた先頭'+tally.limit.take+'区間'}が対象</Typography>
            )}
          </>
        ) : (
          <Typography component="output">{row} · {result.count}件</Typography>
        )}
        {tally?.kind === 'intersection' && (
          <Typography>
            同じ場面に{tally.pairs.map(p => '「' + p.group + ' / ' + p.name + '」').join(' かつ ')}
          </Typography>
        )}
        {result.group && (
          <Typography>
            グループ「{result.group.name}」
            {result.group.value !== undefined && <>のラベル「{result.group.value}」</>}
            {result.group.absent ? 'がない区間' : 'がある区間'}
          </Typography>
        )}
        {labels && (
          <Typography>
            ラベル「{labels.left}」{qualifier}
          </Typography>
        )}
        <Typography variant="caption">{result.authoredEvent ? '件数表示のみ' : '件数表示のみ · 純正ボタンの操作は無効'}</Typography>
      </Stack>
    );
  return (
    <Stack spacing={0.5}>
      {tally?.kind === 'occurrences' && (
        <>
          <Typography component="output">
            {tally.group && 'グループ「' + tally.group + '」内の'}
            {tally.name ? 'ラベル「' + tally.name + '」' : '全ラベル'} · 延べ
            {result.occurrences}件
          </Typography>
          {tally.limit && (
            <Typography variant="caption">
              {tally.limit.offset<0 || tally.limit.take<0 ? limitDescription(tally.limit)+'を集計'
                : '開始順で'+tally.limit.offset+'場面を除いた先頭'+tally.limit.take+'場面から集計'}
            </Typography>
          )}
        </>
      )}
      {tally?.kind === 'intersection' && (
        <Typography>
          同じ場面に{tally.pairs.map(p => '「' + p.group + ' / ' + p.name + '」').join(' かつ ')}
        </Typography>
      )}
      {tally?.kind === 'pair' && (
        <Typography>
          グループ「{tally.group}」内の
          {tally.name ? 'ラベル「' + tally.name + '」' : '全ラベル'}
        </Typography>
      )}
      {tally?.kind === 'numeric' && (
        <Typography>
          グループ「{tally.group}」の値{' '}
          {tally.tests.map((t) => t.comparison + ' ' + t.value).join(' かつ ')}
        </Typography>
      )}
      <Typography>
        {row} · {result.count}件
      </Typography>
      {result.movieSelection && (result.authoredMovie || result.archivePreview) && (
        <Typography variant="caption">コード画面では上の集計条件と別に、指定ラベルの全行を再生します。</Typography>
      )}
      {!result.movieSelection && (result.authoredMovie || result.archivePreview) && (
        <Typography variant="caption">コード画面のボタンからも再生できます</Typography>
      )}
      {result.authoredEvent && (
        <Typography variant="caption">表示専用の集計 · 対象場面はここから再生できます</Typography>
      )}
      {result.reportOnly && !result.authoredMovie && !result.archivePreview && !result.authoredEvent && (
        <Typography variant="caption">
          Report 専用 · 純正ボタンの操作は無効
        </Typography>
      )}
      {labels && (
        <Typography variant="body2">
          ラベル「{labels.left}」{qualifier}{labels.operator === 'not' && ' なし'}
          {labels.operator === 'and not' &&
            ' から除外 「' + [labels.right, ...(labels.more ?? [])].join('」「') + '」'}
          {(labels.operator === 'and' || labels.operator === 'or') &&
            [labels.right, ...(labels.more ?? [])]
              .map(
                (value) =>
                  (labels.operator === 'and' ? ' かつ ' : ' または ') +
                  '「' +
                  value +
                  '」',
              )
              .join('')}
        </Typography>
      )}
      {result.group && (
        <Typography variant="body2">
          同じ場面にグループ「{result.group.name}」
          {result.group.value !== undefined && <>のラベル「{result.group.value}」</>}
          {result.group.absent ? 'なし' : 'あり'}
        </Typography>
      )}
      {result.times?.map(({ field, comparison, seconds }, index) => (
        <Typography variant="body2" key={index}>
          {field === 'startTime' ? '開始' : field === 'duration' ? '長さ' : '終了'} {comparison} {seconds} 秒
        </Typography>
      ))}
      <Stack direction="row" flexWrap="wrap">
        <Button
          disabled={(detached(source)&&!source.playable)||!result.count || result.count > MAX_ANALYSIS_REVIEW_IDS}
          onClick={() => send('play')}
        >
          場面を再生
        </Button>
        {!preview && (
          <Button disabled={detached(source)||!result.count} onClick={() => send('playlist')}>
            プレイリストに追加
          </Button>
        )}
      </Stack>
      {!preview && (
        <ReportReturn
          source={source}
          readScenes={readScenes}
          count={result.count}
        />
      )}
    </Stack>
  );
}

export function sendEvidence(
  source: TimelineWindowSyncPayload,
  count: number,
  scenes: TimelineWindowSyncPayload['timeline'],
  action: 'play' | 'playlist',
): void {
  const ids = scenes.map((item) => item.id);
  if (
    !ids.length ||
    ids.length !== count ||
    new Set(ids).size !== ids.length ||
    (action === 'play' && ids.length > MAX_ANALYSIS_REVIEW_IDS)
  )
    return;
  if(detached(source)){
    if(action==='play')source.preview(ids);
    return;
  }
  sendTimelineWindowCommand({
    type: 'report-evidence',
    documentId: source.documentId,
    source: source.frontTimelineName ?? '',
    ids,
    action,
  });
}

export function playChartSeries(
  source: TimelineWindowSyncPayload,
  result: CountResult,
): void {
  sendEvidence(
    source,
    result.count,
    source.timeline.filter((scene) => matchesCount(scene, result)),
    'play',
  );
}
