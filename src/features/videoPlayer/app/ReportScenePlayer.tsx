import { useEffect, useRef, useState } from 'react';
import {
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
import { ReportSegment } from './ReportSegment';
import { ReportReelSelection } from './ReportReelSelection';
import { reportSpan } from './reportSpan';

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
      parts={parts}
      part={cursor.index}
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
  parts,
  part,
  last,
  previousSource,
  nextSource,
  angles,
  scenes,
  title,
  close,
}: {
  parts: ReelPart[];
  part: number;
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
  const [choosing, setChoosing] = useState(false);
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
    <Dialog open onClose={choosing ? undefined : close} fullWidth>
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
            <ReportSegment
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
            {parts.every((p) => p.source.pkg.selectionKey) && (
              <Button
                onClick={() => {
                  setPlaying(false);
                  setChoosing(true);
                }}
              >
                Playlist用に選択
              </Button>
            )}
            <Button onClick={close}>閉じる</Button>
          </Stack>
        </Stack>
      </DialogContent>
      {choosing && (
        <ReportReelSelection
          parts={parts}
          part={part}
          angle={angle}
          index={index}
          close={() => setChoosing(false)}
        />
      )}
    </Dialog>
  );
}
