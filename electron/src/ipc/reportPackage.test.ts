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

async function nativeGame() {
  const game = path.join(root, 'native.SCVideo');
  const stream = path.join(game, 'Video', 'Stream0000');
  await mkdir(stream, { recursive: true });
  await writeFile(path.join(game, 'Video/video.json'), '{"id":"game"}');
  await writeFile(path.join(stream, 'a.mp4'), 'local');
  const manifest = {
    id: 'stream',
    name: 'Main',
    segments: [{ fileName: 'a.mp4', offset: 0 }],
  };
  const setStream = (value: unknown) =>
    writeFile(path.join(stream, 'stream.json'), JSON.stringify(value));
  await setStream(manifest);
  const file = path.join(game, 'First.SCTimeline');
  const data = JSON.stringify({
    timeline: {
      uniqueId: 't',
      packagePath: '/ignored',
      rows: [
        {
          uniqueId: 'r',
          name: 'Scrum',
          color: '#abcdef',
          rowNum: 0,
          instances: [
            {
              uniqueId: 'same',
              notes: 'Memo',
              startTime: 1.25,
              endTime: 2,
              labels: [{ group: 'Area', name: 'Centre' }],
            },
          ],
        },
      ],
    },
  });
  await writeFile(file, data);
  return { game, file, data, manifest, setStream, stream };
}
it('selects native and working games together and scopes repeated native timeline IDs without writing', async () => {
  const { game, data, file } = await nativeGame();
  const other = await make('working');
  const result = await readReportPackages([other, game]);
  expect(result[1].timelines[0].document.instances[0]).toMatchObject({
    id: 'same',
    memo: 'Memo',
    startTime: 1.25,
    labels: [{ group: 'Area', name: 'Centre' }],
  });
  expect(result[1].angles[0].clips[0].source).toMatch(
    /native.SCVideo\/Video\/Stream0000\/a.mp4$/,
  );
  await writeFile(
    path.join(game, 'Second.SCTimeline'),
    data.replace('Memo', 'Other'),
  );
  const [snapshot] = await readReportPackages([game]);
  const items = snapshot.timelines.map((t) => t.document.instances[0]);
  expect(items[0].id).not.toBe(items[1].id);
  expect(items.map((i) => i.memo)).toEqual(['Memo', 'Other']);
  expect(await readFile(file, 'utf8')).toBe(data);
  expect((await readReportPackages([game]))[0]).toEqual(snapshot);
});
it('withholds unconfirmed time and muted media but keeps valid counts', async () => {
  const { game, manifest, setStream } = await nativeGame();
  for (const value of [
    { ...manifest, isAudioMuted: true },
    { ...manifest, segments: [{ fileName: 'a.mp4', offset: 50 }] },
  ]) {
    await setStream(value);
    expect((await readReportPackages([game]))[0]).toMatchObject({
      angles: [],
      timelines: [{ name: 'First.SCTimeline' }],
    });
  }
});
it('rejects malformed, escaped, repeated and unsupported sources atomically', async () => {
  const { game, file, manifest, setStream } = await nativeGame();
  await expect(readReportPackages([game, game])).rejects.toThrow();
  await expect(readReportPackages([game, root])).rejects.toThrow();
  await setStream({
    ...manifest,
    segments: [{ fileName: '../a.mp4', offset: 0 }],
  });
  await expect(readReportPackages([game])).rejects.toThrow();
  await setStream(manifest);
  await writeFile(file, '{}');
  await expect(readReportPackages([game])).rejects.toThrow();
});
it.skipIf(process.platform === 'win32')(
  'does not follow linked native metadata',
  async () => {
    const { game, stream } = await nativeGame();
    const { rename, symlink } = await import('node:fs/promises');
    const file = path.join(stream, 'stream.json');
    const outside = path.join(root, 'outside.json');
    await rename(file, outside);
    await symlink(outside, file);
    await expect(readReportPackages([game])).rejects.toThrow();
  },
);

it('keeps the report when the native package has timelines alone and never follows packagePath', async () => {
  const { game } = await nativeGame();
  await rm(path.join(game, 'Video'), { recursive: true });
  const [report] = await readReportPackages([game]);
  expect(report.angles).toEqual([]);
  expect(report.timelines[0].document.instances[0].memo).toBe('Memo');
});
