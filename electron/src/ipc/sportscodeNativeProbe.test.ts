import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import {
  inspectNativeSportscodePackage,
  NativeSportscodeMediaMissing,
} from './sportscodeNativeProbe';

it('inventories native timeline and stream data without opening video or an external source', async () => {
  const temp = await fs.mkdtemp(
    path.join(os.tmpdir(), 'synthetic-sportscode-'),
  );
  try {
    const bundle = path.join(temp, 'Synthetic.SCVideo');
    const video = path.join(bundle, 'Video');
    const primary = path.join(video, 'Stream0000');
    const secondary = path.join(video, 'Stream0001');
    await fs.mkdir(primary, { recursive: true });
    await fs.mkdir(secondary);
    const timeline = JSON.stringify({
      timeline: {
        uniqueId: 'native-id',
        rows: [],
        packagePath: 'not-on-this-computer',
      },
    });
    const timelinePath = path.join(bundle, 'Synthetic.SCTimeline');
    await fs.writeFile(timelinePath, timeline);
    await fs.writeFile(path.join(video, 'video.json'), '{"id":"video-id"}');
    const manifest = path.join(primary, 'stream.json');
    await fs.writeFile(
      manifest,
      JSON.stringify({
        id: 'first',
        name: 'Wide',
        segments: [{ fileName: 'one.mov', offset: 0 }],
      }),
    );
    await fs.writeFile(
      path.join(secondary, 'stream.json'),
      '{"id":"second","name":"Near","isAudioMuted":false}',
    );
    await fs.writeFile(
      path.join(primary, 'one.mov'),
      'stub, not a decodable video',
    );
    await fs.writeFile(
      path.join(secondary, 'two.mp4'),
      'stub, not a decodable video',
    );
    const snapshot = await inspectNativeSportscodePackage(bundle);
    expect(snapshot.document).toEqual({ version: 2, rows: [], instances: [] });
    expect(snapshot.streams).toEqual([
      {
        folder: 'Stream0000',
        name: 'Wide',
        files: ['one.mov'],
        declared: [{ basename: 'one.mov', offset: 0 }],
      },
      {
        folder: 'Stream0001',
        name: 'Near',
        files: ['two.mp4'],
        declared: [],
        sourceAudioMuted: false,
      },
    ]);
    expect(await fs.readFile(timelinePath, 'utf8')).toBe(timeline);
    await fs.writeFile(
      manifest,
      JSON.stringify({
        id: 'first',
        name: 'Wide',
        segments: [{ fileName: '../one.mov', offset: 0 }],
      }),
    );
    await expect(inspectNativeSportscodePackage(bundle)).rejects.toThrow(
      '映像区間',
    );
    await fs.rm(secondary, { recursive: true });
    await fs.unlink(path.join(primary, 'one.mov'));
    await expect(
      inspectNativeSportscodePackage(bundle),
    ).rejects.not.toBeInstanceOf(NativeSportscodeMediaMissing);
    await fs.writeFile(
      manifest,
      JSON.stringify({
        id: 'first',
        name: 'Wide',
        segments: [{ fileName: 'one.mov', offset: 0 }],
      }),
    );
    await expect(inspectNativeSportscodePackage(bundle)).rejects.toBeInstanceOf(
      NativeSportscodeMediaMissing,
    );
    expect(await fs.readFile(timelinePath, 'utf8')).toBe(timeline);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
});
