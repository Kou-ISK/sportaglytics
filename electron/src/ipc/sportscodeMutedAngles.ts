import fs from 'node:fs/promises';
import path from 'node:path';
import type { PackageAnglePayload } from './packageTypes';
import { runMediaProcess } from './mediaProcessRunner';
import { checkMigrationCapacity } from './packageSourceSnapshot';
import { inspectMovieGaps } from './sportscodeMovieEdits';

const invalid = () =>
  new Error(
    'ミュート対象の映像・時刻・音声を確認できません。作業コピーを作成しませんでした。',
  );
const probe = async (file: string, output: boolean) => {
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
      '-enable_drefs',
      '0',
      '-show_entries',
      'format=duration:stream=codec_type,codec_name,start_pts,duration_ts,time_base,duration,nb_frames,width,height:stream_side_data=rotation',
      '-of',
      'json',
      file,
    ],
    { timeoutMs: 15000, maxOutputBytes: 65536 },
  );
  const { streams, format } = JSON.parse(result.stdout) as {
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      start_pts?: number;
      duration_ts?: number;
      time_base?: string;
      duration?: string;
      nb_frames?: string;
      width?: number;
      height?: number;
      side_data_list?: Array<{ rotation?: number }>;
    }>;
    format?: { duration?: string };
  };
  const videos = streams?.filter((s) => s.codec_type === 'video');
  const video = videos?.[0];
  const frames = Number(video?.nb_frames);
  const duration = Number(video?.duration);
  if (
    !streams ||
    videos?.length !== 1 ||
    video?.codec_name !== 'h264' ||
    streams.some(
      (s) => s.codec_type !== 'video' && (output || s.codec_type !== 'audio'),
    ) ||
    video.start_pts !== 0 ||
    !Number.isSafeInteger(video.duration_ts) ||
    !(Number(video.duration_ts) > 0) ||
    !video.time_base ||
    !video.width ||
    !video.height ||
    !Number.isSafeInteger(frames) ||
    frames <= 0 ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    Number(format?.duration) !== duration
  )
    throw invalid();
  return {
    audio: streams.length > 1,
    identity: JSON.stringify([
      video.width,
      video.height,
      video.time_base,
      video.duration_ts,
      frames,
      duration,
      video.side_data_list?.map((s) => s.rotation ?? 0).filter(Boolean) ?? [],
    ]),
  };
};

// A direct Open can opt into a *silent copy*. Keep the original and the
// explicit importer's original-audio route independent. No player, export,
// or session may obtain a muted source's audio through the resulting package.
export async function stageMutedAngles(
  staging: string,
  angles: PackageAnglePayload[],
  muted: ReadonlySet<string>,
): Promise<void> {
  const { getFfmpegPath } = await import('../mediaTools');
  let required = 0;
  for (const angle of angles) {
    for (const clip of angle.clips) {
      required +=
        (await fs.stat(clip.source)).size * (muted.has(angle.id) ? 2 : 1);
    }
  }
  await checkMigrationCapacity(staging, required);
  for (const [index, angle] of angles.entries()) {
    if (!muted.has(angle.id)) continue;
    for (const [part, clip] of angle.clips.entries()) {
      if (
        clip.sourceKind !== 'local' ||
        !/\.(mp4|mov|m4v)$/i.test(clip.source) ||
        (await inspectMovieGaps(clip.source))
      )
        throw invalid();
      const original = await probe(clip.source, false);
      if (!original.audio) continue;
      const directory = path.join(staging, 'silent-' + index + '-' + part);
      await fs.mkdir(directory);
      const file = path.join(directory, path.parse(clip.source).name + '.mp4');
      await runMediaProcess(
        getFfmpegPath(),
        [
          '-nostdin',
          '-v',
          'error',
          '-xerror',
          '-n',
          '-protocol_whitelist',
          'file',
          '-f',
          'mov',
          '-enable_drefs',
          '0',
          '-i',
          clip.source,
          '-map',
          '0:v:0',
          '-map_metadata',
          '-1',
          '-map_chapters',
          '-1',
          '-an',
          '-c:v',
          'copy',
          file,
        ],
        { timeoutMs: 300000, maxOutputBytes: 65536 },
      );
      const copy = await probe(file, true);
      if (copy.identity !== original.identity) throw invalid();
      clip.source = file;
    }
  }
}
