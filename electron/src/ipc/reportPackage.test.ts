import { afterEach, beforeEach, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { readReportPackages } from './reportPackage';
let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'report-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});
async function make(
  name: string,
  relativePath = 'videos/main.mp4',
  offset = 0,
) {
  const folder = path.join(root, name + '.stpkg');
  await mkdir(path.join(folder, '.metadata'), { recursive: true });
  await mkdir(path.join(folder, 'videos'));
  await writeFile(path.join(folder, 'videos/main.mp4'), '');
  const clip = {
    sourceKind: 'local',
    timelineStartSeconds: offset,
    gapBeforeSeconds: offset,
    relativePath,
  };
  await writeFile(
    path.join(folder, '.metadata/config.json'),
    JSON.stringify({
      angles: [{ sourceKind: 'local', relativePath, clips: [clip] }],
    }),
  );
  const document = {
    version: 2,
    rows: [],
    instances: [{ id: 'same', actionName: name, startTime: 1, endTime: 2 }],
  };
  await writeFile(
    path.join(folder, 'timeline.json'),
    JSON.stringify({
      version: 3,
      active: 'one',
      timelines: ['one', 'two'].map((name) => ({ name, document })),
    }),
  );
  return folder;
}
it('isolates identical IDs, keeps timelines intact and limits shifted media to counts', async () => {
  const a = await make('A'),
    b = await make('B', 'videos/main.mp4', 1);
  const file = path.join(a, 'timeline.json');
  const raw = await readFile(file);
  const result = await readReportPackages([a, b]);
  expect(
    result.map((p) =>
      p.timelines.map((t) => t.document.instances[0].actionName),
    ),
  ).toEqual([
    ['A', 'A'],
    ['B', 'B'],
  ]);
  expect(result[0].movie).toMatch(/^file:/);
  expect(result[1].movie).toBeNull();
  expect(await readFile(file)).toEqual(raw);
});
it('refuses duplicate or escaping selections without partial results', async () => {
  const a = await make('A'),
    bad = await make('B', 'videos/../../private.mp4');
  await expect(readReportPackages([a, a])).rejects.toThrow();
  await expect(readReportPackages([a, bad])).rejects.toThrow();
  await expect(readReportPackages(Array(17).fill(a))).rejects.toThrow();
});
