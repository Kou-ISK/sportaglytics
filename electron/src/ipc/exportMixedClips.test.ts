import { beforeEach, expect, it, vi } from 'vitest';
import { runMediaProcess } from './mediaProcessRunner';
import { planClipJoin, prepareMixedClips, verifyMixedClip } from './exportMixedClips';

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

it('uses each clip inspection once when incompatible stream clocks prevent copying', async () => {
  const typed = { ...picture, codec_name: 'h264', extradata_hash: 'SHA256:fixture', time_base: '1/90000' };
  probe.mockResolvedValueOnce(media(typed)).mockResolvedValueOnce(
    media({ ...typed, time_base: '1/30000', avg_frame_rate: '30/1' }, sound),
  );
  const result = await planClipJoin(['first', 'second'], [1, 1]);
  expect(probe).toHaveBeenCalledTimes(2);
  expect(result?.clips.map(clip => clip.count)).toEqual([30, 30]);
  expect(result?.clips[0].args).toContain('anullsrc=r=48000:cl=stereo');
  expect(result?.clips[1].args).toContain('0:a:0');
  // Same filenames in a new job do not carry any old audio or clock facts.
  probe.mockResolvedValue(media(typed));
  expect(await planClipJoin(['first', 'second'], [1, 1])).toBeNull();
  expect(probe).toHaveBeenCalledTimes(4);
});

it('assembles slides on the 720p meeting clock with original mono and bounded silence', async () => {
  probe.mockResolvedValueOnce(media(picture, { ...sound, channels: 1, channel_layout: 'mono' }));
  const result = await planClipJoin(['intro.png', 'angle.mov', 'end.png'], [1, 1, 2], new Set([0, 2]));
  expect(probe).toHaveBeenCalledTimes(1);
  expect(probe.mock.calls[0][1].at(-1)).toBe('angle.mov');
  expect(result?.clips.map(c => [c.count, c.audioSeconds])).toEqual([[30, 1], [30, 1], [60, 2]]);
  expect(result?.clips[2].args.join(' ')).toContain('-t 2 -i end.png');
  expect(result?.clips[0].args).toContain('anullsrc=r=48000:cl=mono');
  expect(result?.clips[1].args).toContain('0:a:0');
  for (const clip of result?.clips ?? []) {
    expect(clip.args.join(' ')).toContain('pad=1280:720:');
    expect(clip.args).toContain('pcm_s16le');
  }
});

it('validates the fallback when the optional copy inspection yields incomplete metadata', async () => {
  probe.mockResolvedValueOnce(media(picture)).mockResolvedValueOnce(media())
    .mockResolvedValueOnce(media());
  await expect(planClipJoin(['first','invalid'],[1,1])).rejects.toThrow(/有効な映像/);
  expect(probe).toHaveBeenCalledTimes(3);
});

import { planRangeJoin } from './exportRangeJoin';
import type { ClipExportItem } from './exportHandlers.types';

const preparedCut = (patch: Partial<ClipExportItem> = {}) => {
  const first = {
    id: 'first', actionName: 'First', startTime: 4, endTime: 5,
    freezeDuration: 2, freezeFrames: [], ...patch,
  };
  const second = { id: 'next', actionName: 'Next', startTime: 4, endTime: 5 };
  return planRangeJoin(
    [first, second], { mainSource: 'main', useDual: false },
    new Map<ClipExportItem, number>([[first, 1], [second, 0]]),
    new Map([
      [0, new Map([['main', { kind: 'materialized', sourcePath: 'gap.mp4', timeOrigin: 4 }]])],
      [1, new Map([['main', { kind: 'direct', sourcePath: 'source.mp4', timeOrigin: 3 }]])],
    ]),
  );
};
const liveSource = { ...picture, duration: '5', nb_frames: '125', r_frame_rate: '25/1' };
const composed = {
  ...picture, avg_frame_rate: '30/1', r_frame_rate: '30/1', nb_frames: '30',
};

it('normalizes a silent cut at its source offset and a stereo timeline without first encoding either again', async () => {
  probe.mockResolvedValueOnce(media(liveSource)).mockResolvedValueOnce(media(composed, sound));
  const result = await preparedCut();
  expect(probe).toHaveBeenCalledTimes(2);
  expect(result?.clips.map(c => [c.count, c.audioSeconds])).toEqual([[30, 1], [30, 1]]);
  const args = result?.clips.map(c => c.args.join(' '));
  expect(args?.[0]).toContain('-ss 1 -t 1 -i source.mp4');
  expect(args?.[0]).toContain('anullsrc=r=48000:cl=stereo');
  expect(args?.[1]).toContain('-ss 0 -t 1 -i gap.mp4');
  expect(args?.[1]).toContain('0:a:0');
  expect(result?.graph).toMatchObject({ count: 60, videoSeconds: 2, audioSeconds: 2 });
  const graph = result?.graph?.args ?? [];
  expect(graph.slice(2, 14)).toEqual([
    '-ss', '1', '-t', '1', '-i', 'source.mp4',
    '-ss', '0', '-t', '1', '-i', 'gap.mp4',
  ]);
  const filters = graph[graph.indexOf('-filter_complex') + 1];
  expect(filters).toContain('anullsrc=r=48000:cl=stereo,atrim=end_sample=48000[a0]');
  expect(filters).toContain('[1:a:0]aresample=48000:first_pts=0,apad,atrim=end_sample=48000[a1]');
  expect(filters).toContain('[v0][v1]concat=n=2:v=1:a=0');
  expect(filters).toContain('[a0][a1]concat=n=2:v=0:a=1');
  expect(graph).toContain('passthrough');
});

it('keeps edits and explicit audio on the regular path and requires proven cut clocks', async () => {
  for (const patch of [
    { audioTrackIndex: 0 }, { freezeAt: 0 }, { annotationPngPrimary: 'ink' },
    { freezeFrames: [{ time: 0, duration: 1 }] }, { slideFrame: 'slide' },
  ]) expect(await preparedCut(patch)).toBeUndefined();
  expect(probe).not.toHaveBeenCalled();
  for (const source of [
    media({ ...liveSource, start_time: '1' }),
    media({ ...liveSource, nb_frames: '124' }),
    media({ ...liveSource, r_frame_rate: '50/1' }),
    media(liveSource, sound),
    media(liveSource, { codec_type: 'data' }),
  ]) {
    probe.mockResolvedValueOnce(source).mockResolvedValueOnce(media(composed, sound));
    expect(await preparedCut()).toBeUndefined();
  }
  probe.mockResolvedValueOnce(media(liveSource))
    .mockResolvedValueOnce(media(composed, { ...sound, duration: '0.75' }));
  expect(await preparedCut()).toBeUndefined();
});


it('keeps explicit MOV boundaries for one-frame cuts, rounded output clocks and large pictures', async () => {
  for (const [first, duration] of [
    [{ ...composed, duration: '5', nb_frames: '150' }, 1/30],
    [liveSource, 0.12],
    [{ ...liveSource, width: 3840, height: 2160 }, 1],
  ] as const) {
    probe.mockResolvedValueOnce(media(first)).mockResolvedValueOnce(media(composed, sound));
    const plan = await preparedCut({ endTime: 4 + duration });
    expect(plan?.clips).toHaveLength(2);
    expect(plan?.graph).toBeUndefined();
  }
});
