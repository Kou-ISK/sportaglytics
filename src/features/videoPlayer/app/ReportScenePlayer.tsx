import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import type { ReportAngle } from '../../../types/ipc/reportPackage';
import type { TimelineData } from '../../../types/timeline/core';
import type { ReelPart } from '../components/Controls/domain/reportReel';
import { reportSpan } from './reportSpan';

type Span = NonNullable<ReturnType<typeof reportSpan>>;

function Segment({
  span,
  playing,
  position,
  finish,
}: {
  span: Span;
  playing: boolean;
  position: { current: number };
  finish: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const done = useRef(false);
  const complete = useRef(finish);
  complete.current = finish;
  useEffect(() => {
    const el = video.current;
    if (!playing || failed || done.current) return;
    let frame = 0;
    let active = true;
    const clock = performance.now();
    const base = position.current;
    const update = () => {
      if (!active || done.current) return;
      const time = el
        ? span.start + el.currentTime - span.sourceTime
        : base + (performance.now() - clock) / 1000;
      position.current = Math.max(span.start, Math.min(span.end, time));
      if (time >= span.end || el?.ended) {
        done.current = true;
        el?.pause();
        if (el?.ended && time < span.end - 0.05) setFailed(true);
        else complete.current();
      }
    };
    const tick = () => {
      update();
      if (active && !done.current) frame = requestAnimationFrame(tick);
    };
    if (el) {
      if (!ready) return;
      el.addEventListener('timeupdate', update);
      el.addEventListener('ended', update);
      void el.play().catch(() => {
        if (active) setFailed(true);
      });
    }
    frame = requestAnimationFrame(tick);
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      el?.removeEventListener('timeupdate', update);
      el?.removeEventListener('ended', update);
      el?.pause();
    };
  }, [playing, ready, failed, position, span.start, span.end, span.sourceTime]);
  if (failed)
    return (
      <Alert severity="error">
        この区間の映像または保存時刻を確認できません。別のアングルを選択してください。
      </Alert>
    );
  if (!span.source)
    return (
      <Stack
        alignItems="center"
        justifyContent="center"
        sx={{
          aspectRatio: '16/9',
          backgroundColor: (t) => t.custom.tokens.media.surface,
          color: (t) => t.custom.tokens.media.foreground,
        }}
      >
        映像なし · {span.start.toFixed(2)}〜{span.end.toFixed(2)} 秒
      </Stack>
    );
  return (
    <video
      ref={video}
      width="100%"
      style={{ visibility: ready ? 'visible' : 'hidden' }}
      playsInline
      src={span.source}
      onError={() => setFailed(true)}
      onLoadedMetadata={(e) => {
        const v = e.currentTarget;
        if (
          !Number.isFinite(v.duration) ||
          v.duration <= span.sourceTime ||
          v.duration + 0.05 < span.sourceTime + span.end - span.start
        ) {
          setFailed(true);
          return;
        }
        v.currentTime = span.sourceTime;
        if (!v.seeking) setReady(true);
      }}
      onSeeked={() => setReady(true)}
    />
  );
}

export function ReportScenePlayer({
  parts,
  close,
}: {
  parts: ReelPart[];
  close: () => void;
}): React.ReactElement {
  const [cursor, setCursor] = useState({ index: 0, last: false });
  const { source, scenes } = parts[cursor.index];
  // A source change always gets its own media clock and angle selection.
  return (
    <SourcePlayer
      key={cursor.index}
      angles={source.pkg.angles}
      scenes={scenes}
      title={
        parts.length > 1
          ? cursor.index + 1 + '/' + parts.length + ' · ' + source.title
          : source.title
      }
      close={close}
      last={cursor.last}
      previousSource={
        cursor.index > 0
          ? () => setCursor({ index: cursor.index - 1, last: true })
          : undefined
      }
      nextSource={
        cursor.index + 1 < parts.length
          ? () => setCursor({ index: cursor.index + 1, last: false })
          : undefined
      }
    />
  );
}

function SourcePlayer({
  last,
  previousSource,
  nextSource,
  angles,
  scenes,
  title,
  close,
}: {
  last: boolean;
  previousSource?: () => void;
  nextSource?: () => void;
  angles: ReportAngle[];
  scenes: TimelineData[];
  title: string;
  close: () => void;
}) {
  const [index, setIndex] = useState(last ? scenes.length - 1 : 0);
  const [angle, setAngle] = useState(0);
  const [playing, setPlaying] = useState(true);
  useEffect(() => {
    const pauseHidden = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener('visibilitychange', pauseHidden);
    return () => document.removeEventListener('visibilitychange', pauseHidden);
  }, []);
  const [start, setStart] = useState(scenes[index].startTime);
  const [serial, setSerial] = useState(0);
  const position = useRef(start);
  const scene = scenes[index];
  const span = reportSpan(angles[angle], start, scene.endTime);
  const move = (time: number) => {
    position.current = time;
    setStart(time);
    setSerial((s) => s + 1);
  };
  const go = (i: number) => {
    setIndex(i);
    move(scenes[i].startTime);
    setPlaying(true);
  };
  const finish = () => {
    if (span && span.end < scene.endTime - 1e-8) move(span.end);
    else if (index + 1 < scenes.length) go(index + 1);
    else if (nextSource) nextSource();
    else {
      setPlaying(false);
      move(scene.endTime);
    }
  };
  return (
    <Dialog open onClose={close} fullWidth>
      <DialogTitle>
        試合の場面を再生 · {title} · {index + 1}/{scenes.length} ·{' '}
        {scene.actionName}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={1}>
          {angles.length === 1 ? (
            <Typography>{angles[0].name}</Typography>
          ) : (
            <TextField
              label="参照アングル"
              size="small"
              select
              value={angle}
              onChange={(e) => {
                setAngle(Number(e.target.value));
                move(position.current);
              }}
            >
              {angles.map((entry, i) => (
                <MenuItem key={i} value={i}>
                  {i + 1} · {entry.name}
                </MenuItem>
              ))}
            </TextField>
          )}
          <Typography>
            {scene.startTime.toFixed(2)}〜{scene.endTime.toFixed(2)} 秒
          </Typography>
          {span ? (
            <Segment
              key={serial}
              span={span}
              position={position}
              playing={playing}
              finish={finish}
            />
          ) : (
            <Typography>
              {scene.startTime >= scene.endTime
                ? '再生できる長さがありません。'
                : '再生終了'}
            </Typography>
          )}
          <Stack direction="row" flexWrap="wrap">
            <Button
              disabled={!index && !previousSource}
              onClick={() => (index ? go(index - 1) : previousSource?.())}
            >
              前の場面
            </Button>
            <Button disabled={!span} onClick={() => setPlaying(!playing)}>
              {playing ? '一時停止' : '再生を続ける'}
            </Button>
            <Button onClick={() => go(index)}>場面の先頭から</Button>
            <Button
              disabled={index + 1 === scenes.length && !nextSource}
              onClick={() =>
                index + 1 < scenes.length ? go(index + 1) : nextSource?.()
              }
            >
              次の場面
            </Button>
            <Button onClick={close}>閉じる</Button>
          </Stack>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
