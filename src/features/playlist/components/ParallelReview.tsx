import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import type { PlaylistItem } from '../../../types/playlist/core';
import type { MediaTimeline } from '../../../shared/media/mediaTimeline';
import { parallelClock } from '../media/parallelClock';

export function ParallelReview({
  item,
  onPause,
}: {
  item: PlaylistItem;
  onPause: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const [position, setPosition] = useState(item.startTime);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);
  const clock = useRef<ReturnType<typeof parallelClock> | undefined>(undefined);
  const { parallelViews, videoSource, videoSource2, startTime, endTime } = item;
  const { count = 0, fingerprint = '' } = parallelViews ?? {};
  useEffect(() => {
    if (!open || !grid) return;
    let disposed = false;
    const fail = () => {
      if (!disposed) setError(true);
    };
    async function setup() {
      if (
        !videoSource ||
        !videoSource2 ||
        !window.electronAPI?.resolveMediaTimelines
      )
        throw Error('Missing pair');
      const all = await window.electronAPI.resolveMediaTimelines(
        [videoSource, videoSource2],
        { count, fingerprint, start: startTime, end: endTime },
      );
      if (disposed) return;
      const videos = Array.from(grid?.querySelectorAll('video') ?? []);
      if (
        all.length !== count ||
        videos.length !== count ||
        !all.every((t): t is MediaTimeline => !!t)
      )
        throw Error('Missing camera');
      clock.current = parallelClock(
        videos,
        all,
        startTime,
        endTime,
        (time, active, loaded) => {
          setPosition(Math.round(time * 1000) / 1000);
          setPlaying(active);
          setReady(loaded);
        },
        fail,
      );
    }
    void setup().catch(fail);
    return () => {
      disposed = true;
      clock.current?.dispose();
      clock.current = undefined;
    };
  }, [open, grid, count, fingerprint, videoSource, videoSource2, startTime, endTime]);
  if (!parallelViews) return null;
  return (
    <>
      <Button
        variant="outlined"
        onClick={() => {
          onPause();
          setReady(false);
          setPlaying(false);
          setError(false);
          setPosition(startTime);
          setOpen(true);
        }}
      >
        {count}映像を同期再生
      </Button>
      <Dialog
        open={open}
        fullWidth
        maxWidth="lg"
        onClose={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') e.stopPropagation();
        }}
      >
        <DialogTitle>
          全視点の同期再生 · {item.actionName} · {count}映像
        </DialogTitle>
        <DialogContent>
          {error ? (
            <Alert severity="error">
              同期した全映像を確認できません。素材、区間、同期設定を確認し、Report
              から追加し直してください。
            </Alert>
          ) : (
            <Box
              ref={setGrid}
              sx={{
                display: 'grid',
                gridTemplateColumns:
                  'repeat(' + (count > 4 ? 3 : 2) + ', minmax(0, 1fr))',
                gap: 1,
              }}
            >
              {Array.from({ length: count }, (_, i) => (
                <Box key={i}>
                  <Typography variant="caption">映像 {i + 1}</Typography>
                  <Box
                    component="video"
                    muted
                    playsInline
                    sx={{
                      width: '100%',
                      maxHeight: count > 4 ? '18vh' : '27vh',
                    }}
                  />
                </Box>
              ))}
            </Box>
          )}
          {!error && (
            <>
              <Typography>
                {ready ? '同期済み' : '読み込み中'} · {position.toFixed(3)} 秒 ·
                映像のみ
              </Typography>
              <input
                type="range"
                aria-label="全視点の再生位置"
                min={startTime}
                max={endTime}
                step="0.001"
                value={position}
                onChange={(e) => clock.current?.seek(Number(e.target.value))}
              />
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            disabled={error || (!ready && !playing)}
            onClick={() => clock.current?.toggle()}
          >
            {playing ? '一時停止' : '再生'}
          </Button>
          <Button onClick={() => setOpen(false)}>閉じる</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
