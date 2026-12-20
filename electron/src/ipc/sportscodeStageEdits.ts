import path from 'node:path';
import type { PackageAnglePayload } from './packageTypes';
import { runMediaProcess } from './mediaProcessRunner';
import { inspectMovieGaps } from './sportscodeMovieEdits';
import { checkMigrationCapacity } from './packageSourceSnapshot';
import fs from 'node:fs/promises';

const unsafePlacement = () => new Error('映像内の空白区間の前後で映像と時刻の一致を確認できません。');

// Only called by direct Open on one explicitly zero-offset movie per angle.
// The uninterrupted primary anchors the clock across every secondary gap.
export async function stageMovieEdits(
  staging: string, angles: PackageAnglePayload[],
): Promise<boolean> {
  if (angles.length < 2 || angles.some(a => a.clips.length !== 1)) return false;
  const plans = [];
  for (const angle of angles) plans.push(await inspectMovieGaps(angle.clips[0].source));
  if (!plans.some(Boolean)) return false;
  if (plans[0]) throw unsafePlacement();
  const { getFfmpegPath, getFfprobePath } = await import('../mediaTools');
  let required = 0;
  for (const [i,angle] of angles.entries()) {
    const size = (await fs.stat(angle.clips[0].source)).size;
    required += plans[i] ? size * 2 : size;
  }
  await checkMigrationCapacity(staging, required);
  for (const [index, spans] of plans.entries()) {
    if (!spans) continue;
    const angle = angles[index];
    const input = angle.clips[0];
    const clips: PackageAnglePayload['clips'] = [];
    for (const [j, span] of spans.entries()) {
      const file = path.join(staging, 'angle-' + (index + 1) + '-part-' + (j + 1) + '.mp4');
      // The source runs are complete, sequential and sync-sample aligned.
      // Split the compressed packets in staging, never write to the selected movie.
      await runMediaProcess(getFfmpegPath(), [
        '-nostdin', '-v', 'error', '-xerror', '-n', '-protocol_whitelist', 'file',
        '-f', 'mov', '-enable_drefs', '0', '-ignore_editlist', '1', '-ss', span.mediaStartSeconds.toFixed(6),
        '-i', input.source, '-map', '0:v:0', '-map_metadata', '-1', '-map_chapters', '-1',
        '-c:v', 'copy', '-frames:v', String(span.frames), file,
      ], {timeoutMs: 300000, maxOutputBytes: 65536});
      const probe = await runMediaProcess(getFfprobePath(), [
        '-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov', '-show_entries',
        'stream=codec_name,start_time,duration,nb_frames:format=duration', '-of', 'json', file,
      ], {timeoutMs: 10000, maxOutputBytes: 65536});
      const output: {
        streams?: {codec_name?: string; start_time?: string; duration?: string; nb_frames?: string}[];
        format?: {duration?: string};
      } = JSON.parse(probe.stdout);
      const video = output.streams?.[0];
      if (output.streams?.length !== 1 || video?.codec_name !== 'h264' ||
          Number(video.start_time) !== 0 || Number(video.nb_frames) !== span.frames ||
          Number(video.duration) !== span.durationSeconds ||
          Number(output.format?.duration) !== span.durationSeconds) throw unsafePlacement();
      clips.push({
        id: input.id + '-edit-' + (j + 1),
        source: file, sourceKind: 'local', gapBeforeSeconds: 0,
        timelineStartSeconds: span.timelineStartSeconds,
        durationSeconds: span.durationSeconds,
      });
    }
    angle.clips = clips;
  }
  return true;
}
