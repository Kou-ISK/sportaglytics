import { ReportComparison } from './ReportComparison';
import type { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';
import { ReportScenePlayer } from './ReportScenePlayer';
import { useMemo, useState } from 'react';
import { Alert, Button, MenuItem, Stack, TextField } from '@mui/material';
import type { ReportPackage } from '../../../types/ipc/reportPackage';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import type { TimelineData } from '../../../types/timeline/core';
import { normalizeTimelineData } from '../../../utils/scTimelineConverter';

type Snapshot = TimelineWindowSyncPayload & {
  preview: (ids: string[]) => void;
  playable: boolean;
};
export function detached(
  source: TimelineWindowSyncPayload,
): source is Snapshot {
  return 'preview' in source && typeof source.preview === 'function';
}

export function useReportPackages(scripted: ReturnType<typeof resolveRecordingLayout>) {
  const [packages, setPackages] = useState<ReportPackage[]>([]);
  const [choice, setChoice] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [scenes, setScenes] = useState<TimelineData[]>([]);
  const options = useMemo(
    () =>
      packages.flatMap((pkg, i) =>
        pkg.timelines.map((t) => ({
          pkg,
          t,
          title: i + 1 + ' · ' + pkg.title + ' / ' + t.name,
        })),
      ),
    [packages],
  );
  const current = options[choice];
  const source = useMemo<Snapshot | undefined>(() => {
    if (!current) return;
    const { pkg, t } = current;
    const timeline = t.document.instances.map((item) =>
      normalizeTimelineData(item, 'preserve'),
    );
    const lookup = new Map(timeline.map((item) => [item.id, item]));
    return {
      documentId: 'preview-' + crypto.randomUUID(),
      syncVersion: 0,
      selectionRequestId: null,
      timeline,
      rows: t.document.rows,
      teamNames: pkg.teams,
      frontTimelineName: t.name,
      reportCanLocate: false,
      reportOnly: true,
      maxSec: 0,
      currentTime: 0,
      isPlaying: false,
      playbackRate: 1,
      selectedIds: [],
      videoSources: [],
      hotkeys: [],
      updatedAt: 0,
      playable: pkg.angles.length > 0,
      preview(ids) {
        if (!pkg.angles.length || !ids.length) return;
        const items = ids.flatMap((id) => lookup.get(id) ?? []);
        if (items.length === ids.length) setScenes(items);
      },
    };
  }, [current]);
  const select = (n: number) => {
    setScenes([]);
    setChoice(n);
  };
  async function pick(mode?: 'folder') {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const picked = await window.electronAPI?.chooseReportPackages?.(mode);
      if (!picked) throw Error();
      if (picked.length) {
        setPackages(picked);
        select(0);
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return {
    source,
    controls: (
      <>
        <Stack direction="row" flexWrap="wrap" gap={1}>
          <Button onClick={() => pick()} disabled={busy}>
            別の試合を選択（複数可）
          </Button>
          <Button onClick={() => pick('folder')} disabled={busy}>
            フォルダー直下の試合を参照
          </Button>
          {!!packages.length && (
            <>
              <TextField
                select
                size="small"
                label="参照する試合とタイムライン"
                value={choice}
                onChange={(e) => select(Number(e.target.value))}
              >
                <MenuItem value={-1}>現在の試合</MenuItem>
                {options.map((o, i) => (
                  <MenuItem key={i} value={i}>
                    {o.title}
                  </MenuItem>
                ))}
              </TextField>
              <Button
                onClick={() => {
                  select(-1);
                  setPackages([]);
                }}
              >
                参照を終了
              </Button>
            </>
          )}
        </Stack>
        {current && options.length > 1 && (
          <ReportComparison preview={(index,items)=>{
            if (!options[index]?.pkg.angles.length || !items.length) return;
            setChoice(index);
            setScenes(items);
          }} options={options} scripted={scripted} select={select} choice={choice} />
        )}
        {failed && (
          <Alert severity="error">
            読み込めません。.stpkg または .SCVideo を16試合以内で選択してください。フォルダーは直下4096項目以内、ドットで始まる名前を除きます。
          </Alert>
        )}
        {current && (
          <Alert severity="info">
            保存時点の集計です。参照先は読み取り専用です。
            {!current.pkg.angles.length &&
              'この映像構成は集計のみ対応しています。'}
          </Alert>
        )}
        {current && current.pkg.angles.length > 0 && !!scenes.length && (
          <ReportScenePlayer
            angles={current.pkg.angles}
            title={current.title}
            scenes={scenes}
            close={() => setScenes([])}
          />
        )}
      </>
    ),
  };
}
