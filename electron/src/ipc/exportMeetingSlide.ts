import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { H264_ENCODER_ARGS } from '../mediaTools';
import { runFfmpegProcess } from './exportFfmpegProcess';
import { silentSlideAudio } from './meetingAudioProfile';
import type { MeetingAudioProfile } from './meetingAudioProfile';

const silence = (profile: MeetingAudioProfile): string[] => ['-f', 'lavfi', '-i', `anullsrc=r=${profile.rate}:cl=${profile.layout}`];
const encodeAudio = (profile: MeetingAudioProfile): string[] => ['-c:a', 'aac', '-ar', String(profile.rate), '-ac', String(profile.channels), '-channel_layout', profile.layout];
const meetingCodec = [...H264_ENCODER_ARGS,
  ...(H264_ENCODER_ARGS.includes('-pix_fmt') ? [] : ['-pix_fmt', 'yuv420p']), '-r', '30',
  '-video_track_timescale', '90000'];

export const writeSlideFrame = async (png: string, frame: string): Promise<void> => {
  await fs.writeFile(png, Buffer.from(frame.slice('data:image/png;base64,'.length), 'base64'), { flag: 'wx', mode: 0o600 });
};

export const renderMeetingSlide = async (getFfmpegPath: () => string,
  frame: string, seconds: number, target: string, progress?: (fraction: number) => void,
  signal?: AbortSignal, profile: MeetingAudioProfile = silentSlideAudio): Promise<void> => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'sportag-slide-'));
  const png = join(dir, 'frame.png');
  try {
    await writeSlideFrame(png, frame);
    await runFfmpegProcess(getFfmpegPath, ['-n', '-f', 'image2', '-loop', '1',
      '-framerate', '30', '-c:v', 'png', '-i', png, ...silence(profile), '-map', '0:v:0',
      '-map', '1:a:0', ...meetingCodec, ...encodeAudio(profile), '-t', String(seconds), target],
      progress ? { durationSeconds: seconds, onProgress: progress } : undefined, signal);
  } finally {
    await fs.rm(png, { force: true });
    await fs.rmdir(dir);
  }
};
