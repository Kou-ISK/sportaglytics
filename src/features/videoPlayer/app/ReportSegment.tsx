import { useEffect, useRef, useState } from 'react';
import { Alert, Stack } from '@mui/material';
import type { reportSpan } from './reportSpan';

type Span = NonNullable<ReturnType<typeof reportSpan>>;

export function ReportSegment({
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
