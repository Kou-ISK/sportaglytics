import { useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Typography,
} from '@mui/material';
import type { ReelPart } from '../components/Controls/domain/reportReel';
import { ReportPlaylist } from './ReportPlaylist';

const pageSize = 20;

// Ordinals are local to this frozen, validated reel. Never join on a
// scene ID alone or rebuild the results against the current timeline.
export function ReportReelSelection({
  parts,
  part,
  index,
  angle,
  close,
}: {
  parts: ReelPart[];
  part: number;
  index: number;
  angle?: number;
  close: () => void;
}) {
  const options = useMemo(() => parts.map((p) => p.source), [parts]);
  const rows = useMemo(
    () =>
      parts.flatMap((p, group) =>
        p.scenes.map((scene, offset) => ({ scene, group, offset })),
      ),
    [parts],
  );
  const current = rows.findIndex(
    (row) => row.group === part && row.offset === index,
  );
  const [picked, pick] = useState(() => new Set([current]));
  const [page, setPage] = useState(() => Math.floor(current / pageSize));
  const [pending, setPending] = useState(false);
  const selected = useMemo(() => {
    const groups = parts.map(() => [] as ReelPart['scenes']);
    rows.forEach(({ scene, group }, i) => {
      if (picked.has(i)) groups[group].push(scene);
    });
    return groups;
  }, [rows, parts, picked]);
  const viewingKey = options[part]?.pkg.selectionKey;
  const from = page * pageSize;
  const flagged = rows.flatMap(({ scene }, i) =>
    scene.reviewFlags?.length ? [i] : [],
  );
  return (
    <Dialog open fullWidth onClose={pending ? undefined : close}>
      <DialogTitle>Playlistに追加する場面</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={1}>
          <Typography role="status">
            選択中 {picked.size} / {rows.length}件
          </Typography>
          <Typography variant="caption">
            参照中の試合ごとに時刻順で追加します。映像のパス、ラベル、ノートも保存されます。
          </Typography>
          <Stack direction="row" flexWrap="wrap">
            <Button
              disabled={pending}
              onClick={() => {
                pick(new Set([current]));
                setPage(Math.floor(current / pageSize));
              }}
            >
              表示中のみ
            </Button>
            <Button
              disabled={pending}
              onClick={() => pick(new Set(rows.keys()))}
            >
              全件を選択
            </Button>
            {!!flagged.length && (
              <Button disabled={pending} onClick={() => pick(new Set(flagged))}>
                フラグありのみ
              </Button>
            )}
            <Button disabled={pending} onClick={() => pick(new Set())}>
              選択を解除
            </Button>
          </Stack>
          {rows.slice(from, from + pageSize).map(({ scene, group }, offset) => {
            const i = from + offset;
            const details = [
              ...(scene.labels?.map((l) =>
                [l.group, l.name].filter(Boolean).join(' / '),
              ) ?? []),
              ...(scene.reviewFlags?.map((name) => '⚑ ' + name) ?? []),
              scene.memo,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <FormControlLabel
                key={i}
                sx={{ overflowWrap: 'anywhere' }}
                label={
                  <Stack component="span">
                    <Typography component="span">
                      {i + 1} · {options[group].title} · {scene.actionName} ·{' '}
                      {scene.startTime.toFixed(2)}〜{scene.endTime.toFixed(2)}{' '}
                      秒 {i === current && '（表示中）'}
                    </Typography>
                    {!!details && (
                      <Typography variant="caption">{details}</Typography>
                    )}
                  </Stack>
                }
                control={
                  <Checkbox
                    disabled={pending}
                    checked={picked.has(i)}
                    onChange={(_, checked) =>
                      pick((old) => {
                        if (pending) return old;
                        const next = new Set(old);
                        if (checked) next.add(i);
                        else next.delete(i);
                        return next;
                      })
                    }
                  />
                }
              />
            );
          })}
          {rows.length > pageSize && (
            <Stack direction="row" alignItems="center">
              <Button
                disabled={pending || page === 0}
                onClick={() => setPage(page - 1)}
              >
                前のページ
              </Button>
              <Typography>
                {page + 1} / {Math.ceil(rows.length / pageSize)}
              </Typography>
              <Button
                disabled={pending || from + pageSize >= rows.length}
                onClick={() => setPage(page + 1)}
              >
                次のページ
              </Button>
            </Stack>
          )}
        </Stack>
      </DialogContent>
      <DialogActions
        sx={{
          flexDirection: 'column',
          alignItems: 'stretch',
          overflowY: 'auto',
          maxHeight: '40vh',
          flexShrink: 1,
        }}
      >
        <ReportPlaylist
          options={options}
          selected={selected}
          onPending={setPending}
          viewing={
            viewingKey && angle !== undefined
              ? { key: viewingKey, angle }
              : undefined
          }
        />
        <Button disabled={pending} onClick={close}>
          映像に戻る
        </Button>
      </DialogActions>
    </Dialog>
  );
}
