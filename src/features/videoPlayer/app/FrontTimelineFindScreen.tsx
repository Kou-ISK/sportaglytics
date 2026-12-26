import { formatTimelineTime } from '../components/Timeline/VisualTimeline/domain/formatTimelineTime';
import { useEffect, useState } from 'react';
import { Box, Typography } from '@mui/material';
import type {
  TimelineWindowSyncPayload,
  TimelineFindAction,
} from '../../../types/ipc/timelineWindow';
import {
  closeFindWindow,
  sendFindAction,
  sendTimelineWindowCommand,
  subscribeTimelineWindowSync,
} from './gateways/timelineWindowGateway';
import { useTimelineReview } from '../components/Timeline/VisualTimeline/review/useTimelineReview';
import { TimelineReviewView } from '../components/Timeline/VisualTimeline/review/TimelineReviewView';

function FindResults({ snapshot }: { snapshot: TimelineWindowSyncPayload }) {
  const review = useTimelineReview(
    snapshot.timeline,
    snapshot.selectedIds,
    snapshot.findDraft?.query ?? '',
    true,
    snapshot.findDraft?.clauses,
    (draft) =>
      sendFindAction({ type: 'draft', documentId: snapshot.documentId, draft }),
  );
  const send = (type: TimelineFindAction['type'], id: string) =>
    sendFindAction({ type, id, documentId: snapshot.documentId });
  useEffect(() => {
    if (!review.open) closeFindWindow();
  }, [review.open]);
  return (
    <TimelineReviewView
      {...review}
      frontTimelineName={snapshot.frontTimelineName}
      formatTime={formatTimelineTime}
      onActivate={(id) => send('select', id)}
      onRevealInTimeline={(id) => send('reveal', id)}
      onEdit={
        snapshot.persistence?.kind === 'load-error'
          ? undefined
          : (id) => send('edit', id)
      }
      onPlay={(id) =>
        sendTimelineWindowCommand({
          type: 'review-instances',
          documentId: snapshot.documentId,
          ids: [id],
        })
      }
      onAddToPlaylist={(items) =>
        sendTimelineWindowCommand({
          type: 'add-to-playlist',
          documentId: snapshot.documentId,
          ids: items.map((x) => x.id),
        })
      }
    />
  );
}

export function FrontTimelineFindScreen() {
  const [snapshot, setSnapshot] = useState<TimelineWindowSyncPayload>();
  useEffect(() => {
    const off = subscribeTimelineWindowSync(setSnapshot);
    sendTimelineWindowCommand({ type: 'request-sync' });
    return off;
  }, []);
  return (
    <Box sx={{ height: '100vh' }}>
      {snapshot ? (
        <FindResults key={snapshot.documentId} snapshot={snapshot} />
      ) : (
        <Typography>表示中のタイムラインを読み込んでいます…</Typography>
      )}
    </Box>
  );
}
