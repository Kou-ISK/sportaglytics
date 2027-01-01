import path from 'node:path';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import type { inspectNativeSportscodePackage } from './sportscodeNativeProbe';
import { runMediaProcess } from './mediaProcessRunner';

type Snapshot = Awaited<ReturnType<typeof inspectNativeSportscodePackage>>;
export type ContentPlacement = {
  timelineStartSeconds: number;
  durationSeconds: number;
};
const dateKey = 'com.apple.quicktime.creationdate';

// This is a separate, user-confirmed clock. Neither a muxer's creation_time
// nor the filesystem clock establishes when the picture was recorded.
export function readContentDate(value: unknown): number {
  const match =
    typeof value === 'string' &&
    /^(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(\.\d{1,3})?(Z|[+-](?:0\d|1[0-4]):?[0-5]\d)$/.exec(
      value,
    );
  if (match) {
    const [, date, h, m, s, fraction = '', zone] = match;
    const local = date + 'T' + h + ':' + m + ':' + s + fraction;
    const time = Date.parse(local + zone);
    if (
      Number.isFinite(time) &&
      !/^(-0000|[+-]14(?!00))/.test(zone.replace(':', '')) &&
      new Date(local + 'Z').toISOString().startsWith(date + 'T')
    )
      return time;
  }
  throw new PlacementError(
    '全クリップに時差を含む有効な QuickTime コンテンツ作成日時が必要です。',
  );
}

export class PlacementError extends Error {}
// Also used by Report for a single zero-offset file per camera. Checking
// its picture duration does not establish or authorize a recording date.
export async function readNativePicture(file: string) {
  if (
    !/\.(mov|mp4|m4v)$/i.test(file) ||
    (await fs.realpath(file)) !== file ||
    !(await fs.lstat(file)).isFile()
  )
    throw new PlacementError(
      'パッケージ内の QuickTime 映像を確認できません。',
    );
  const { getFfprobePath } = await import('../mediaTools');
  const result = await runMediaProcess(
    getFfprobePath(),
    [
      '-v',
      'error',
      '-protocol_whitelist',
      'file',
      '-f',
      'mov',
      '-show_entries',
      'format=duration:format_tags=' +
        dateKey +
        ':stream=codec_type,start_time,duration',
      '-of',
      'json',
      file,
    ],
    { timeoutMs: 10000, maxOutputBytes: 65536 },
  );
  const parsed: {
    format?: { tags?: Record<string, unknown>; duration?: string };
    streams?: { codec_type?: string; start_time?: string; duration?: string }[];
  } = JSON.parse(result.stdout);
  const date = parsed.format?.tags?.[dateKey];
  const durationSeconds = Number(parsed.format?.duration);
  const videos = parsed.streams?.filter((v) => v.codec_type === 'video');
  if (
    videos?.length !== 1 ||
    !/^0(?:\.0+)?$/.test(videos[0].start_time ?? '') ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0 ||
    Number(videos[0].duration) !== durationSeconds
  )
    throw new PlacementError('映像の先頭と長さを一意に確認できません。');
  return { date, durationSeconds };
}

export async function previewContentClock(snapshot: Snapshot) {
  const { streams } = snapshot;
  if (
    streams.some(
      (s) =>
        !s.declared.length ||
        s.declared.length !== s.files.length,
    ) ||
    streams.reduce((count, s) => count + s.declared.length, 0) > 16
  )
    throw new PlacementError(
      '日時で配置できるのは宣言と一致した映像、合計16本までです。',
    );
  const media = [];
  let origin: number | undefined;
  const intervals: string[] = [];
  for (const stream of streams) {
    const id = 'sportscode-' + stream.folder;
    const times: string[] = [];
    let end = 0;
    // Never reorder a manifest, even when its clock looks out of order.
    for (const [i, { basename }] of stream.declared.entries()) {
      const file = path.join(
        path.dirname(snapshot.timelinePath),
        'Video',
        stream.folder,
        basename,
      );
      const { date, durationSeconds } = await readNativePicture(file);
      const start = readContentDate(date);
      origin ??= start;
      const timelineStartSeconds = (start - origin) / 1000;
      const finish = timelineStartSeconds + durationSeconds;
      if (timelineStartSeconds < end || finish > 86400)
        throw new PlacementError(
          '撮影時刻が逆順、重複、基準より前、または24時間の範囲外です。',
        );
      end = finish;
      media.push({
        id,
        name: stream.name.trim() || stream.folder,
        clipId: id + '-source-' + (i + 1),
        file,
        basename,
        sourceAudioMuted: stream.sourceAudioMuted,
        placement: { timelineStartSeconds, durationSeconds },
      });
      times.push(
        timelineStartSeconds + '〜' + Number(finish.toFixed(6)) + '秒',
      );
    }
    intervals.push(stream.folder + '  ' + times.join('、'));
  }
  if (origin === undefined) throw new PlacementError('基準日時がありません。');
  let through = 0;
  for (const clip of media
    .map((m) => m.placement)
    .sort((a, b) => a.timelineStartSeconds - b.timelineStartSeconds)) {
    if (clip.timelineStartSeconds > through)
      throw new PlacementError('全アングルが同時に途切れる配置は未対応です。');
    through = Math.max(
      through,
      clip.timelineStartSeconds + clip.durationSeconds,
    );
  }
  const zeroUTC = new Date(origin).toISOString();
  const key = createHash('sha256')
    .update(JSON.stringify([dateKey, zeroUTC, media.map((c) => c.placement)]))
    .digest('hex');
  return { media, clock: { key, zeroUTC, intervals } };
}
