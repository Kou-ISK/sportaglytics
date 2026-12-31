import { hasPackageCount } from '../components/Controls/domain/reportSelectionPool';
import { commonTeams, alignTeams, type ReportCodes } from './reportCodeRows';
import { ReportFind } from './ReportFind';
import {
  reportReel,
  type ReelPart,
  type PlaySelection,
} from '../components/Controls/domain/reportReel';
import {
  scopedScenes,
  type ChartSource,
} from '../components/Controls/domain/aggregateChart';
import { ReportSources } from './ReportSources';
import { ReportComparison } from './ReportComparison';
import type { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';
import { ReportScenePlayer } from './ReportScenePlayer';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, MenuItem, Stack, TextField } from '@mui/material';
import type { ReportPackage } from '../../../types/ipc/reportPackage';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';

type Snapshot = TimelineWindowSyncPayload & {
  preview: (ids: string[]) => void;
  playable: boolean;
};
export function detached(
  source: TimelineWindowSyncPayload,
): source is Snapshot {
  return 'preview' in source && typeof source.preview === 'function';
}

export function useReportPackages(
  scripted: ReturnType<typeof resolveRecordingLayout>,
  codes?: ReportCodes,
) {
  const [packages, setPackages] = useState<ReportPackage[]>([]);
  useEffect(() => {
    const key = packages[0]?.selectionKey;
    return () => {
      if (key)
        void window.electronAPI?.endReportSelection?.(key).catch(() => {});
    };
  }, [packages]);
  const [choice, setChoice] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [included, include] = useState<ChartSource[]>();
  const [reel, setReel] = useState<ReelPart[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const all = useMemo(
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
  const [first, setFirst] = useState('');
  const raw = included ?? all;
  const teams = useMemo(() => commonTeams(raw), [raw]);
  const options = useMemo(() => alignTeams(raw, first), [raw, first]);
  const current = options[choice];
  function show(parts: ReelPart[] | undefined) {
    setUnavailable(!parts);
    setReel(parts ?? []);
  }
  const playAll: PlaySelection = (groups) => show(reportReel(options, groups));
  const source = useMemo<Snapshot | undefined>(() => {
    if (!current) return;
    const { pkg, t } = current;
    const timeline = scopedScenes(current);
    if (!timeline) return;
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
        show(
          items.length === ids.length
            ? reportReel([current], [items])
            : undefined,
        );
      },
    };
  }, [current]);
  const select = (n: number) => {
    setReel([]);
    setUnavailable(false);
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
        include(undefined);
        setFirst('');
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
    detached: !!current,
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
              {all.length > 1 && (
                <ReportSources
                  options={all}
                  selected={raw}
                  busy={busy}
                  apply={(next) => {
                    if (
                      next.length === raw.length &&
                      next.every((source, i) => source === raw[i])
                    )
                      return;
                    setFirst('');
                    include(next);
                    select(Math.max(0, next.indexOf(raw[choice])));
                  }}
                />
              )}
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
              {current && teams.length > 0 && (
                <TextField
                  select
                  size="small"
                  label="テンプレートのチーム1"
                  value={first}
                  disabled={busy}
                  helperText="参照中だけチームの順を揃えます。順序を変えると検索とチェックを解除します。"
                  onChange={(e) => {
                    setFirst(e.target.value);
                    select(choice);
                  }}
                >
                  <MenuItem value="">各試合の保存順</MenuItem>
                  {teams.map((t) => (
                    <MenuItem key={t} value={t}>
                      {t}
                    </MenuItem>
                  ))}
                </TextField>
              )}
              <Button
                onClick={() => {
                  setFirst('');
                  select(-1);
                  include(undefined);
                  setPackages([]);
                }}
              >
                参照を終了
              </Button>
            </>
          )}
        </Stack>
        {current && !source && (
          <Alert severity="error">
            区間の ID または時刻が不正な参照先です。
          </Alert>
        )}
        {current && (
          <ReportFind codes={codes} options={options} playAll={playAll} />
        )}
        {current && source && (all.length > 1 || hasPackageCount(scripted)) && (
          <ReportComparison
            codes={codes}
            playAll={playAll}
            preview={(index, items) => {
              if (!options[index]?.pkg.angles.length || !items.length) return;
              const parts = reportReel([options[index]], [items]);
              if (parts) setChoice(index);
              show(parts);
            }}
            options={options}
            scripted={scripted}
            select={select}
            choice={choice}
          />
        )}
        {failed && (
          <Alert severity="error">
            読み込めません。.stpkg または .SCVideo
            を16試合以内で選択してください。フォルダーは直下4096項目以内、ドットで始まる名前を除きます。
          </Alert>
        )}
        {current && (
          <Alert severity="info">
            保存時点の集計です。参照先は読み取り専用です。
            {!current.pkg.angles.length &&
              'この映像構成は集計のみ対応しています。'}
          </Alert>
        )}
        {unavailable && (
          <Alert severity="warning">
            全件の映像・区間を特定できません。参照先と時間、再生件数を確認してください。
          </Alert>
        )}
        {current && !!reel.length && (
          <ReportScenePlayer parts={reel} close={() => setReel([])} />
        )}
      </>
    ),
  };
}
