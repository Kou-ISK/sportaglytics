import { beforeEach, expect, it, vi } from 'vitest';
import { runMediaProcess } from './mediaProcessRunner';
import { prepareMixedClips, verifyMixedClip } from './exportMixedClips';

vi.mock('./mediaProcessRunner', () => ({ runMediaProcess: vi.fn() }));
vi.mock('../mediaTools', () => ({
  getFfprobePath: () => '/probe',
  H264_ENCODER_ARGS: ['-c:v', 'encoder'],
}));
const probe = vi.mocked(runMediaProcess);
const picture = {
  codec_type: 'video',
  width: 320,
  height: 180,
  start_time: '0',
  duration: '1',
  avg_frame_rate: '25/1',
  nb_frames: '25',
};
const sound = {
  codec_type: 'audio',
  codec_name: 'aac',
  channels: 2,
  channel_layout: 'stereo',
  sample_rate: '48000',
  start_time: '0',
  duration: '1',
};
const media = (...streams: object[]) => ({
  stderr: '',
  stdout: JSON.stringify({
    streams,
    format: { start_time: '0', duration: '1' },
  }),
});
beforeEach(() => probe.mockReset());

it('uses the presentation origin and inserts silence only on tracks without audio', async () => {
  probe
    .mockResolvedValueOnce(media(picture))
    .mockResolvedValueOnce(
      media(
        {
          ...picture,
          start_time: '0.5',
          avg_frame_rate: '30/1',
          duration: '0.5',
          side_data_list: [{ rotation: 90 }],
        },
        sound,
      ),
    );
  const { clips, hasAudio } = await prepareMixedClips(['a', 'b'], [1, 1]);
  expect(hasAudio).toBe(true);
  expect(clips.map((clip) => clip.count)).toEqual([30, 30]);
  expect(clips[0].args).toContain('anullsrc=r=48000:cl=stereo');
  expect(clips[1].args.join(' ')).not.toContain('anullsrc');
  expect(clips[1].args).toContain('0:a:0');
  expect(clips[1].args.join(' ')).toContain('scale=102:180');
  expect(clips[1].args.join(' ')).toContain('tpad=start=15:');
  expect(clips[1].args.join(' ')).toContain('atrim=end_sample=48000');
});
it('rounds the cumulative boundaries instead of rounding each event upwards', async () => {
  probe.mockResolvedValue(media(picture));
  const { clips, hasAudio } = await prepareMixedClips(
    ['a', 'b', 'c', 'd'],
    [0.1, 0.1, 0.1, 0.1],
  );
  expect(hasAudio).toBe(false);
  expect(clips.map((clip) => clip.count)).toEqual([3, 2, 3, 2]);
  expect(clips.every((clip) => clip.audioSeconds === null)).toBe(true);
  await expect(prepareMixedClips(['a', 'b'], [1, 0.001])).rejects.toThrow(
    /フレーム/,
  );
});
it('checks both tracks before publishing even if container duration looks correct', async () => {
  const expected = { count: 25, videoSeconds: 1, audioSeconds: 1 };
  probe.mockResolvedValueOnce(media(picture, sound));
  await verifyMixedClip('ok', expected);
  for (const bad of [
    { nb_frames: '21' },
    { duration: '0.8' },
    { start_time: '0.3' },
  ]) {
    probe.mockResolvedValueOnce(media({ ...picture, ...bad }, sound));
    await expect(verifyMixedClip('bad', expected)).rejects.toThrow(/映像/);
  }
  for (const tracks of [
    [],
    [{ ...sound, duration: '0.3' }],
    [{ ...sound, start_time: '0.2' }],
  ]) {
    probe.mockResolvedValueOnce(media(picture, ...tracks));
    await expect(verifyMixedClip('bad', expected)).rejects.toThrow(/音声/);
  }
});
