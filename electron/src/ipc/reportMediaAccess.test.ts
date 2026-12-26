import { afterEach, expect, it, vi } from 'vitest';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { readReportPackages } from './reportPackage';

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>();
  return { ...real, access: vi.fn(real.access) };
});
let root: string;
afterEach(async () => {
  vi.mocked(access).mockReset();
  if (root) await rm(root, { recursive: true, force: true });
});
it.each(['EACCES', 'EPERM'])(
  'omits unreadable media but rejects unreadable metadata (%s)',
  async (code) => {
    root = await mkdtemp(join(tmpdir(), 'report-access-'));
    const saved = join(root, 'saved.stpkg');
    const native = join(root, 'native.SCVideo');
    const stream = join(native, 'Video', 'Stream0000');
    await mkdir(stream, { recursive: true });
    await mkdir(join(saved, 'videos'), { recursive: true });
    await mkdir(join(saved, '.metadata'));
    await writeFile(
      join(saved, 'timeline.json'),
      '{"version":2,"rows":[],"instances":[]}',
    );
    const angles = ['main', 'side'].map((id) => {
      const media = {
        relativePath: 'videos/' + id + '.mp4',
        sourceKind: 'local',
      };
      return {
        ...media,
        id,
        name: id,
        clips: [{ ...media, timelineStartSeconds: 0, gapBeforeSeconds: 0 }],
      };
    });
    await writeFile(
      join(saved, '.metadata/config.json'),
      JSON.stringify({ angles }),
    );
    for (const angle of angles)
      await writeFile(join(saved, angle.relativePath), 'local');
    await writeFile(
      join(native, 'T.SCTimeline'),
      '{"timeline":{"uniqueId":"t","rows":[]}}',
    );
    await writeFile(join(native, 'Video/video.json'), '{"id":"v"}');
    await writeFile(join(stream, 'side.mp4'), 'local');
    await writeFile(
      join(stream, 'stream.json'),
      JSON.stringify({
        id: 's',
        name: 'side',
        segments: [{ fileName: 'side.mp4', offset: 0 }],
      }),
    );
    const denied = new Set(['side.mp4']);
    vi.mocked(access).mockImplementation(async (file) => {
      if (denied.has(basename(String(file))))
        throw Object.assign(Error('unavailable'), { code });
    });
    const games = await readReportPackages([saved, native]);
    expect(games.map((g) => g.angles.map((a) => a.name))).toEqual([
      ['main'],
      [],
    ]);
    expect(games.map((g) => g.timelines.length)).toEqual([1, 1]);
    for (const file of ['stream.json', 'T.SCTimeline', 'config.json']) {
      denied.add(file);
      await expect(readReportPackages([saved, native])).rejects.toMatchObject({
        code,
      });
      denied.delete(file);
    }
  },
);
