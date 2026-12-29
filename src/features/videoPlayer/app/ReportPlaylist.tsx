import { sendReportSelection } from './gateways/reportSelectionGateway';
import { useState } from 'react';
import { Button, Typography } from '@mui/material';
import type { ReportDelivery } from '../../../types/ipc/reportPackage';
import type { ChartSource } from '../components/Controls/domain/aggregateChart';
import type { TimelineData } from '../../../types/timeline/core';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../types/ipc/analysisWindow';

export function ReportPlaylist({
  options,
  selected,
}: {
  options: ChartSource[];
  selected: TimelineData[][];
}) {
  const [pending, send] = useState(false);
  const [result, finish] = useState<{
    groups: TimelineData[][];
    state: ReportDelivery;
  }>();
  const status = result?.groups === selected ? result.state : undefined;
  const count = selected.reduce((n, items) => n + items.length, 0);
  async function add() {
    if (pending) return;
    send(true);
    try {
      const request = selected.flatMap((rows, index) => {
        if (!rows.length) return [];
        const { pkg, t } = options[index];
        if (!pkg.selectionKey || !pkg.angles.length) throw Error();
        return [
          {
            selectionKey: pkg.selectionKey,
            timeline: pkg.timelines.indexOf(t),
            ids: rows.map((item) => item.id),
          },
        ];
      });
      const state = await sendReportSelection(request);
      finish({ groups: selected, state: state ?? 'unavailable' });
    } catch {
      finish({ groups: selected, state: 'unavailable' });
    } finally {
      send(false);
    }
  }
  if (!options.every((s) => s.pkg.selectionKey)) return null;
  return (
    <>
      <Button
        disabled={
          pending ||
          !count ||
          count > MAX_ANALYSIS_REVIEW_IDS ||
          status === 'sent'
        }
        onClick={add}
      >
        チェックした場面をPlaylistに追加
      </Button>
      {status === 'sent' && (
        <Typography>
          Playlistに送信しました。保存は追加先で行ってください。
        </Typography>
      )}
      {status === 'cancelled' && (
        <Typography>追加をキャンセルしました。</Typography>
      )}
      {status === 'unavailable' && (
        <Typography role="alert">
          一括追加できません。選択と追加先、元映像を確認してください。既存IDのあるSTPKGまたは各アングル単一映像のSCVideoを2アングルまで扱えます。
        </Typography>
      )}
    </>
  );
}
