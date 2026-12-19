import { Button, Stack, Typography } from '@mui/material';
import type { ReactElement } from 'react';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../types/ipc/analysisWindow';
import type { CountResult } from '../components/Controls/domain/instanceCounts';
import { sendTimelineWindowCommand } from './gateways/timelineWindowGateway';

/** Evidence is a user action in Report, never an instruction from the file. */
export function InstanceCountReport({
  result,
  source,
}: {
  result: CountResult;
  source: TimelineWindowSyncPayload;
}): ReactElement {
  const send = (action: 'play' | 'playlist'): void => {
    const ids = source.timeline
      .filter(
        (item) => result.row === undefined || item.actionName === result.row,
      )
      .map((item) => item.id);
    if (
      !ids.length ||
      ids.length !== result.count ||
      (action === 'play' && ids.length > MAX_ANALYSIS_REVIEW_IDS)
    )
      return;
    sendTimelineWindowCommand({
      type: 'report-evidence',
      documentId: source.documentId,
      source: source.frontTimelineName ?? '',
      ids,
      action,
    });
  };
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
      <Typography>
        {result.row === undefined ? 'すべての行' : '行「' + result.row + '」'} ·{' '}
        {result.count}件
      </Typography>
      <Stack direction="row" flexWrap="wrap">
        <Button
          disabled={!result.count || result.count > MAX_ANALYSIS_REVIEW_IDS}
          onClick={() => send('play')}
        >
          場面を再生
        </Button>
        <Button disabled={!result.count} onClick={() => send('playlist')}>
          プレイリストに追加
        </Button>
      </Stack>
    </Stack>
  );
}
