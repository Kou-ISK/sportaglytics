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
it('isolates identical IDs, keeps timelines intact and limits incomplete shifted media to counts', async () => {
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
  expect(result[0].angles[0].clips[0].source).toMatch(/^file:/);
  expect(result[1].angles).toEqual([]);
  expect(await readFile(file)).toEqual(raw);
});
it('refuses duplicate or escaping selections without partial results', async () => {
  const a = await make('A'),
    bad = await make('B', 'videos/../../private.mp4');
  await expect(readReportPackages([a, a])).rejects.toThrow();
  await expect(readReportPackages([a, bad])).rejects.toThrow();
  await expect(readReportPackages(Array(17).fill(a))).rejects.toThrow();
});
it('binds sync to playback order and withholds ambiguous media without losing evidence', async () => {
  const root = await make('split');
  const config = path.join(root, '.metadata/config.json');
  const media = { relativePath: 'videos/main.mp4', sourceKind: 'local' };
  const a = { ...media, id: 'a', timelineStartSeconds: 0, durationSeconds: 2 };
  const b = {
    ...media,
    id: 'b',
    timelineStartSeconds: 3,
    durationSeconds: 2,
    gapBeforeSeconds: 1,
  };
  const main = { ...media, id: 'main', name: 'wide', clips: [b, a] };
  const side = { ...media, id: 'side', name: 'near', clips: [a] };
  const data = {
    primaryAngleId: 'main',
    angles: [side, main],
    syncData: { isAnalyzed: true, syncOffset: 2, angleOffsets: [0, -1.25] },
  };
  const read = async (values: unknown) => {
    await writeFile(config, JSON.stringify(values));
    return (await readReportPackages([root]))[0];
  };
  expect((await read(data)).angles).toMatchObject([
    { name: 'wide', offsetSeconds: 0, clips: [{ id: 'a' }, { id: 'b' }] },
    { name: 'near', offsetSeconds: -1.25 },
  ]);
  const offline = 'videos/offline.mp4';
  const missing = {
    ...side,
    relativePath: offline,
    clips: [{ ...a, relativePath: offline }],
  };
  expect(
    (await read({ ...data, angles: [missing, main] })).angles,
  ).toMatchObject([{ name: 'wide', offsetSeconds: 0 }]);
  for (const bad of [
    { gapBeforeSeconds: 0 },
    { timelineStartSeconds: 1 },
    { id: 'a' },
    { durationSeconds: -1 },
  ]) {
    const result = await read({
      ...data,
      angles: [side, { ...main, clips: [a, { ...b, ...bad }] }],
    });
    expect(result.angles).toMatchObject([
      { name: 'near', offsetSeconds: -1.25 },
    ]);
    expect(result.timelines).toHaveLength(2);
  }
  for (const invalid of [
    { angles: [main, main] },
    { syncData: { isAnalyzed: true } },
    { secondaryAngleId: 'main' },
  ]) {
    expect((await read({ ...data, ...invalid })).angles).toEqual([]);
  }
});
