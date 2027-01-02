import { sendReportSelection } from './gateways/reportSelectionGateway';
import { useMemo, useState } from 'react';
import { Button, Typography } from '@mui/material';
import type { ReportDelivery } from '../../../types/ipc/reportPackage';
import type { ChartSource } from '../components/Controls/domain/aggregateChart';
import type { TimelineData } from '../../../types/timeline/core';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../types/ipc/analysisWindow';

export function ReportPlaylist({
  options,
  selected,
  onPending,
  viewing,
}: {
  options: ChartSource[];
  selected: TimelineData[][];
  onPending?: (pending: boolean) => void;
  viewing?: { key: string; angle: number };
}) {
  const [cameras, setCameras] = useState(new Map<string, number[]>());
  const [parallel, setParallel] = useState(new Set<string>());
  const [sequences, setSequences] = useState(new Set<string>());
  const multi = new Map<string, ChartSource>();
  options.forEach(({ pkg }, index) => {
    if (
      pkg.selectionKey &&
      (pkg.angles.length >= 2 || pkg.sequence) &&
      selected[index]?.length &&
      !multi.has(pkg.selectionKey)
    )
      multi.set(pkg.selectionKey, options[index]);
  });
  const [pending, send] = useState(false);
  const [result, finish] = useState<{ key: string; state: ReportDelivery }>();
  const [lastSent, remember] = useState<string>();
  // A fresh array can describe exactly the same transfer. Compare the ordered
  // IPC payload, including the source, timeline and camera pair, within this
  // picker only. A cancelled second request must not forget the first success.
  const request = useMemo(() => {
    const groups = selected.flatMap((rows, index) => {
      if (!rows.length) return [];
      const { pkg, t } = options[index];
      return [
        {
          selectionKey: pkg.selectionKey ?? '',
          ...(pkg.sequence && parallel.has(pkg.selectionKey ?? '')
            ? { asParallel: true as const }
            : pkg.sequence && sequences.has(pkg.selectionKey ?? '')
              ? { asSequence: true as const }
              : cameras.has(pkg.selectionKey ?? '') && {
                  angleIndices: cameras.get(pkg.selectionKey ?? ''),
                }),
          timeline: pkg.timelines.indexOf(t),
          ids: rows.map((item) => item.id),
        },
      ];
    });
    return { groups, key: JSON.stringify(groups) };
  }, [selected, options, cameras, sequences, parallel]);
  const status =
    request.key === lastSent
      ? 'sent'
      : result?.key === request.key
        ? result.state
        : undefined;
  const count = selected.reduce((n, items) => n + items.length, 0);
  async function add() {
    if (pending || status === 'sent') return;
    send(true);
    onPending?.(true);
    try {
      if (
        request.groups.some((g) => g.timeline < 0 || !g.selectionKey) ||
        selected.some((rows, i) => rows.length && !options[i].pkg.angles.length)
      )
        throw Error();
      const state = await sendReportSelection(request.groups);
      if (state === 'sent') remember(request.key);
      finish({ key: request.key, state: state ?? 'unavailable' });
    } catch {
      finish({ key: request.key, state: 'unavailable' });
    } finally {
      send(false);
      onPending?.(false);
    }
  }
  if (!options.every((s) => s.pkg.selectionKey)) return null;
  return (
    <>
      {Array.from(multi, ([key, { pkg, title: sourceName }]) => {
        const together = !!pkg.sequence && parallel.has(key);
        const sequence = !!pkg.sequence && sequences.has(key);
        const pair =
          cameras.get(key) ?? (pkg.angles.length === 2 ? [0, 1] : []);
        const change = (next: number[]) => {
          if (pending) return;
          const choices = new Map(cameras);
          // The ordinary two-camera order is the original IPC request, even
          // after switching angles. It must not create a new send identity.
          if (pkg.angles.length === 2 && next[0] === 0 && next[1] === 1)
            choices.delete(key);
          else choices.set(key, next);
          setCameras(choices);
        };
        return (
          <fieldset key={key} disabled={pending}>
            <legend>{sourceName} · Playlist に保存する映像</legend>
            {pkg.sequence &&
              pkg.angles.length >= 3 &&
              (pkg.sequence === 'synchronized' ||
                pkg.angles.every(
                  (a) =>
                    a.clips.length === 1 &&
                    a.clips[0].timelineStartSeconds === 0,
                )) && (
                <label>
                  <input
                    type="checkbox"
                    checked={together}
                    disabled={sequence}
                    onChange={(event) => {
                      const next = new Set(parallel);
                      if (event.target.checked) next.add(key);
                      else next.delete(key);
                      setParallel(next);
                    }}
                  />
                  全視点を1場面として同期再生
                </label>
              )}
            {pkg.sequence && (
              <label>
                <input
                  type="checkbox"
                  checked={sequence}
                  disabled={together}
                  onChange={(event) => {
                    const next = new Set(sequences);
                    if (event.target.checked) next.add(key);
                    else next.delete(key);
                    setSequences(next);
                  }}
                />
                {pkg.angles.length > 1
                  ? '全映像をアングル別に順番に追加'
                  : '連続する素材を分割して追加'}
              </label>
            )}
            {together ? (
              <Typography>
                参照形式で保存し、Playlist の詳細から全{pkg.angles.length}
                映像を同時再生できます。通常再生と書き出しには先頭2映像を使います。
              </Typography>
            ) : sequence ? (
              <Typography>
                場面ごとに{pkg.angles.length}映像を表示順で保存します。
                {pkg.sequence === 'native' &&
                  'ファイル境界で項目を分け、空白があれば全件停止します。'}
                各項目にラベルとノートが付きます。
              </Typography>
            ) : (
              pkg.angles.length > 1 && (
                <>
                  {viewing?.key === key && pkg.angles[viewing.angle] && (
                    <Button
                      disabled={pending}
                      onClick={() => change([viewing.angle])}
                    >
                      表示したアングルのみ使う（{viewing.angle + 1} ·{' '}
                      {pkg.angles[viewing.angle].name}）
                    </Button>
                  )}
                  {pkg.angles.length === 2 ? (
                    <label>
                      映像の順序
                      <select
                        aria-label={sourceName + ' の保存映像'}
                        value={pair.join(',')}
                        onChange={(e) => {
                          const order = [[0, 1], [1, 0], [0], [1]].find(
                            (pair) => pair.join(',') === e.target.value,
                          );
                          if (order) change(order);
                        }}
                      >
                        <option value="0,1">両方（1 → 2）</option>
                        <option value="1,0">両方（2 → 1）</option>
                        {pkg.angles.map((angle, index) => (
                          <option key={index} value={index}>
                            {index + 1} · {angle.name} のみ
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    ['主映像', '副映像'].map((title, slot) => (
                      <label key={title}>
                        {title}
                        <select
                          aria-label={sourceName + ' の' + title}
                          value={pair[slot] ?? ''}
                          disabled={slot === 1 && !pair.length}
                          onChange={(e) => {
                            if (pending) return;
                            const value = e.target.value;
                            const next = pair.slice();
                            if (value === '') next.length = slot;
                            else {
                              next[slot] = Number(value);
                              if (next[0] === next[1]) next.length = 1;
                            }
                            change(next);
                          }}
                        >
                          <option value="">
                            {slot ? 'なし' : '選択してください'}
                          </option>
                          {pkg.angles.map((angle, index) => (
                            <option
                              key={index}
                              value={index}
                              disabled={slot === 1 && index === pair[0]}
                            >
                              {index + 1} · {angle.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))
                  )}
                </>
              )
            )}
          </fieldset>
        );
      })}
      <Button
        disabled={
          pending ||
          Array.from(multi).some(
            ([key, { pkg }]) =>
              pkg.angles.length > 2 &&
              !(pkg.sequence && (sequences.has(key) || parallel.has(key))) &&
              !cameras.get(key)?.length,
          ) ||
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
          一括追加できません。選択と追加先、元映像を確認してください。映像の空白や時差が不明な区間は追加できません。通常は最大2映像で、SCVideoは場面ごとに各素材内に収まり、開始時刻の一致が必要です。対応する試合では順番に追加するか、区間全体を含む映像を1つ選んでください。
        </Typography>
      )}
    </>
  );
}
