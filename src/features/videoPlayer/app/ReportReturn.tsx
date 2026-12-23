import { detached } from './useReportPackages';
import { Button, Stack, Typography } from '@mui/material';
import { useState, type ReactElement } from 'react';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import type { TimelineData } from '../../../types/timeline/core';
import { sendTimelineWindowCommand } from './gateways/timelineWindowGateway';

/** Navigation is explicit. The file never chooses a playback command or edits data. */
export function ReportReturn({
  source,
  readScenes,
  count,
}: {
  source: TimelineWindowSyncPayload;
  readScenes: () => readonly TimelineData[];
  count: number;
}): ReactElement | null {
  const [id, setId] = useState<string>();
  if (!count) return null;
  const scenes = id ? readScenes() : [];
  const index = scenes.findIndex((scene) => scene.id === id);
  const item = scenes[index];
  return (
    <Stack spacing={0.5}>
      <Button
        aria-expanded={!!id}
        onClick={() => setId(id ? undefined : readScenes()[0]?.id)}
      >
        {id ? '一覧を閉じる' : '元の場面を確認'}
      </Button>
      {id &&
        (!item || scenes.length !== count ? (
          <Typography>対象が変わりました。開き直してください。</Typography>
        ) : (
          <>
            <Typography>
              {index + 1} / {count} · {item.actionName} ·{' '}
              {item.startTime.toFixed(2)}〜{item.endTime.toFixed(2)} 秒
            </Typography>
            {item.labels?.length ? (
              <Typography variant="body2">
                {item.labels
                  .map((l) => (l.group ? l.group + ' / ' + l.name : l.name))
                  .join(' · ')}
              </Typography>
            ) : null}
            {item.memo && <Typography variant="body2">{item.memo}</Typography>}
            <Stack direction="row" flexWrap="wrap">
              <Button
                disabled={!index}
                onClick={() => setId(scenes[index - 1].id)}
              >
                前へ
              </Button>
              <Button
                disabled={index >= scenes.length - 1}
                onClick={() => setId(scenes[index + 1].id)}
              >
                次へ
              </Button>
              {detached(source) && (
                <Button
                  disabled={!source.playable || item.endTime <= item.startTime}
                  onClick={() => source.preview([item.id])}
                >
                  この場面だけ再生
                </Button>
              )}
              <Button
                disabled={detached(source) || !source.reportCanLocate}
                onClick={() =>
                  sendTimelineWindowCommand({
                    type: 'report-evidence',
                    action: 'locate',
                    source: source.frontTimelineName ?? '',
                    documentId: source.documentId,
                    ids: [item.id],
                    syncVersion: source.syncVersion,
                  })
                }
              >
                タイムラインで選択
              </Button>
            </Stack>
            <Typography variant="caption">
              {detached(source)
                ? '参照中の試合は変更できません。'
                : source.reportCanLocate
                  ? '選択後、ラベルモードで修正できます。'
                  : '表示中のタイムラインで、再生・収録・同期操作を停止してから選択してください。'}
            </Typography>
          </>
        ))}
    </Stack>
  );
}
