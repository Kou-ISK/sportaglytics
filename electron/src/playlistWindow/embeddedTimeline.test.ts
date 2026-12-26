import { expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEmbeddedTimelines } from './embeddedTimeline';

it('applies the secondary offset exactly once, then guards the actual later file until commit', async () => {
  const root = await mkdtemp(join(tmpdir(), 'playlist-map-'));
  try {
    const dir = join(root, 'match.stpkg');
    await mkdir(join(dir, '.metadata'), { recursive: true });
    const names = ['a.mp4', 'b.mp4'];
    for (const name of names) await writeFile(join(dir, name), 'media');
    await writeFile(
      join(dir, '.metadata', 'config.json'),
      JSON.stringify({
        syncData: { isAnalyzed: true, syncOffset: 1 },
        angles: [
          { id: 'main', relativePath: 'm.mp4' },
          {
            id: 'side',
            clips: names.map((relativePath, i) => ({
              id: 'part' + i,
              relativePath,
              timelineStartSeconds: i * 6,
              durationSeconds: 5,
            })),
          },
        ],
      }),
    );
    const plans = createEmbeddedTimelines();
    const src = join(dir, names[0]);
    const other = join(dir, names[1]);
    const range = await plans.resolve(src, { start: 3, end: 7 });
    expect(range.segments).toEqual([
      { sourcePath: src, sourceStart: 4, duration: 1 },
      { sourceStart: 0, duration: 1 },
      { sourcePath: other, sourceStart: 0, duration: 2 },
    ]);
    plans.assertCurrent();
    await writeFile(other, 'different');
    expect(plans.assertCurrent).toThrow('PLAYLIST_MEDIA_SOURCE_CHANGED');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
