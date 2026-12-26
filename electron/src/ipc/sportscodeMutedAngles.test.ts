import { it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { runMediaProcess } from './mediaProcessRunner';
import { stageMutedAngles } from './sportscodeMutedAngles';
import type { PackageAnglePayload } from './packageTypes';

vi.mock('../mediaTools', () => ({
  getFfprobePath: () => 'probe',
  getFfmpegPath: () => 'mux',
}));
vi.mock('./mediaProcessRunner', () => ({ runMediaProcess: vi.fn() }));

const video = {
  codec_type: 'video',
  codec_name: 'h264',
  duration: '6',
  duration_ts: 76800,
  start_pts: 0,
  time_base: '1/12800',
  width: 160,
  height: 90,
  nb_frames: '300',
};
const audio = { codec_type: 'audio' };
const probe = (...streams: object[]) => ({
  stdout: JSON.stringify({ streams, format: { duration: '6' } }),
  stderr: '',
});
const processMedia = vi.mocked(runMediaProcess);
let root: string;
let angles: PackageAnglePayload[];
let source: string;
const stage = () => stageMutedAngles(root, angles, new Set(['secondary']));
beforeEach(async () => {
  processMedia.mockReset();
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'sc-angles-'));
  source = path.join(root, 'source.mov');
  await fs.writeFile(source, 'untouched');
  angles = ['primary', 'secondary'].map((id) => ({
    id,
    name: 'Same',
    clips: [
      {
        id: id + '-1',
        source,
        sourceKind: 'local',
        gapBeforeSeconds: 0,
        timelineStartSeconds: 1,
      },
    ],
  }));
});
afterEach(async () => fs.rm(root, { recursive: true, force: true }));

it('selects only the declared angle ID and verifies silent staging before replacing its source', async () => {
  processMedia
    .mockResolvedValueOnce(probe(video, audio, audio))
    .mockResolvedValueOnce({ stdout: '', stderr: '' })
    .mockResolvedValueOnce(probe(video));
  await stage();
  expect(angles[0].clips[0].source).toBe(source);
  expect(angles[1].clips[0]).toEqual({
    id: 'secondary-1',
    sourceKind: 'local',
    source: path.join(root, 'silent-1-0', 'source.mp4'),
    gapBeforeSeconds: 0,
    timelineStartSeconds: 1,
  });
  expect(processMedia.mock.calls[1][1]).toEqual(
    expect.arrayContaining([
      '-n',
      '-an',
      '-enable_drefs',
      '0',
      '-map',
      '0:v:0',
      '-c:v',
      'copy',
    ]),
  );
  expect(await fs.readFile(source, 'utf8')).toBe('untouched');
});
it('does not remux an already silent movie', async () => {
  processMedia.mockResolvedValueOnce(probe(video));
  await stage();
  expect(angles[1].clips[0].source).toBe(source);
  expect(processMedia).toHaveBeenCalledTimes(1);
});
it.each([
  [probe(video, audio)],
  [probe({ ...video, start_pts: 300 })],
  [probe({ ...video, duration_ts: 76799 })],
  [probe({ ...video, nb_frames: '299' })],
  [probe({ ...video, side_data_list: [{ rotation: 90 }] })],
  [probe(video, video)],
  [probe({ ...video, codec_name: 'hevc' })],
])('refuses inconsistent or still audible output %#', async (output) => {
  processMedia
    .mockResolvedValueOnce(probe(video, audio))
    .mockResolvedValueOnce({ stdout: '', stderr: '' })
    .mockResolvedValueOnce(output);
  await expect(stage()).rejects.toThrow('ミュート');
  expect(angles[1].clips[0].source).toBe(source);
});
