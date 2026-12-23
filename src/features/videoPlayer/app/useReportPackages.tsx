import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
} from '@mui/material';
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

function ScenePlayer({
  movie,
  scenes,
  title,
  close,
}: {
  movie: string;
  scenes: TimelineData[];
  title: string;
  close: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  const scene = scenes[index];
  return (
    <Dialog open onClose={close} fullWidth>
      <DialogTitle>
        試合の場面を再生 · {title} · {index + 1}/{scenes.length} · {scene.actionName}
      </DialogTitle>
      <DialogContent>
        {failed ? (
          <Alert severity="error">この場面の映像を再生できません。</Alert>
        ) : (
          <video
            key={index}
            width="100%"
            controls
            src={movie}
            onError={() => setFailed(true)}
            onLoadedMetadata={(e) => {
              const video = e.currentTarget;
              if (
                !(
                  scene.startTime < scene.endTime &&
                  scene.endTime <= video.duration + 0.05
                )
              ) {
                setFailed(true);
                return;
              }
              video.currentTime = scene.startTime;
              void video.play().catch(() => {
                if (video.isConnected) setFailed(true);
              });
            }}
            onTimeUpdate={(e) => {
              const video = e.currentTarget;
              if (video.currentTime >= scene.endTime && !video.paused) {
                video.pause();
                if (index + 1 < scenes.length) setIndex(index + 1);
              }
            }}
            onEnded={() => {
              if (index + 1 < scenes.length) setIndex(index + 1);
            }}
          />
        )}
        <Stack direction="row">
          <Button
            disabled={!index}
            onClick={() => {
              setFailed(false);
              setIndex(index - 1);
            }}
          >
            前の場面
          </Button>
          <Button
            disabled={index + 1 === scenes.length}
            onClick={() => {
              setFailed(false);
              setIndex(index + 1);
            }}
          >
            次の場面
          </Button>
          <Button onClick={close}>閉じる</Button>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}

export function useReportPackages() {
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
      playable: !!pkg.movie,
      preview(ids) {
        if (!pkg.movie || !ids.length) return;
        const items = ids.flatMap((id) => lookup.get(id) ?? []);
        if (items.length === ids.length) setScenes(items);
      },
    };
  }, [current]);
  const select = (n: number) => {
    setScenes([]);
    setChoice(n);
  };
  async function pick() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const picked = await window.electronAPI?.chooseReportPackages?.();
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
          <Button onClick={pick} disabled={busy}>
            別の試合を選択（複数可）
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
        {failed && (
          <Alert severity="error">
            読み込めません。保存済みの .stpkg を16試合以内で選択してください。
          </Alert>
        )}
        {current && (
          <Alert severity="info">
            保存時点の集計です。参照先は読み取り専用です。
            {!current.pkg.movie && 'この映像構成は集計のみ対応しています。'}
          </Alert>
        )}
        {current?.pkg.movie && !!scenes.length && (
          <ScenePlayer
            movie={current.pkg.movie}
            title={current.title}
            scenes={scenes}
            close={() => setScenes([])}
          />
        )}
      </>
    ),
  };
}
