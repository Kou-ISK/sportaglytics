// @vitest-environment node
import { expandSequence } from './expandSequence';
import { preflightClipExport } from './exportPreflight';
import { DEFAULT_CLIP_EXPORT_OVERLAY_SETTINGS } from '../../../src/shared/clipExport/clipExportTypes';
import { it, expect, afterEach, vi } from 'vitest';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, writeFile, readFile, rm, realpath } from 'node:fs/promises';
import { reopenParallel } from './reopenParallel';
import { readReportPackages } from './reportPackage';
import {
  prepareReportPlaylist,
  selectReportScenes,
  type ReportSelection,
} from './reportPlaylist';
import { readMediaTimeline } from './mediaTimelineSource';

vi.mock('./packageMediaCompositionService', () => ({ probeMedia: vi.fn() }));
const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { force: true, recursive: true });
});
async function fixture(id?: string) {
  const dir = await mkdtemp(join(tmpdir(), 'report-delivery-'));
  dirs.push(dir);
  const root = join(dir, 'test.stpkg');
  const meta = join(root, '.metadata');
  await mkdir(meta, { recursive: true });
  await mkdir(join(root, 'videos'));
  const angles = ['side', 'wide'].map((name) => {
    const media = {
      sourceKind: 'local',
      relativePath: 'videos/' + name + '.mp4',
      id: name,
    };
    return {
      ...media,
      clips: [{ ...media, timelineStartSeconds: 0, durationSeconds: 12 }],
    };
  });
  for (const a of angles)
    await writeFile(join(root, a.relativePath), 'fixture');
  await writeFile(
    join(meta, 'config.json'),
    JSON.stringify({
      angles,
      primaryAngleId: 'wide',
      secondaryAngleId: 'side',
      syncData: { isAnalyzed: true, syncOffset: 3, angleOffsets: [0, 1.25] },
    }),
  );
  if (id)
    await writeFile(join(meta, 'package-id.json'), JSON.stringify({ id }));
  const document = {
    version: 2,
    rows: [],
    instances: ['one', 'two'].map((id, i) => ({
      id,
      startTime: 2 * i,
      endTime: 2 * i + 1,
      actionName: 'Row',
    })),
  };
  await writeFile(
    join(root, 'timeline.json'),
    JSON.stringify({
      version: 3,
      active: 'A',
      timelines: ['A', 'B'].map((name) => ({ name, document })),
    }),
  );
  return root;
}
async function scan(...paths: string[]) {
  const pool: ReportSelection = new Map();
  await readReportPackages(paths, undefined, (pkg, root, verify) =>
    pool.set(String(pool.size), { pkg, root, verify }),
  );
  return pool;
}
const pick = { selectionKey: '0', timeline: 0, ids: ['two'] };
it('uses full-row positions, separate timeline IDs and the player angle order even when stored backwards', async () => {
  const root = await fixture(randomUUID());
  const pool = await scan(root);
  const plan = await prepareReportPlaylist(
    selectReportScenes(pool, [pick, { ...pick, timeline: 1 }]),
  );
  await plan.verify();
  expect(plan.items.map((i) => i.sourceInstanceNumber)).toEqual([2, 2]);
  expect(plan.items[0].timelineItemId).not.toEqual(
    plan.items[1].timelineItemId,
  );
  expect(plan.items[0].mediaReference?.mediaPath).toBe('videos/wide.mp4');
  expect(plan.items[0].mediaReference2?.mediaPath).toBe('videos/side.mp4');
  expect(
    (await readMediaTimeline(plan.items[0].videoSource!))?.offsetSeconds,
  ).toBe(0);
  expect(
    (await readMediaTimeline(plan.items[0].videoSource2!))?.offsetSeconds,
  ).toBe(1.25);
  await writeFile(join(root, 'timeline.json'), 'changed');
  await expect(plan.verify()).rejects.toThrow();
});
it('cannot invent a scene, duplicate a hit, reuse another key or change clocks', async () => {
  const pool = await scan(await fixture(randomUUID()));
  for (const invalid of [
    [pick, pick],
    [{ ...pick, ids: ['two', 'two'] }],
    [{ ...pick, ids: ['no'] }],
    [{ ...pick, timeline: 2 }],
    [{ ...pick, selectionKey: 'X' }],
  ]) {
    expect(() => selectReportScenes(pool, invalid)).toThrow();
  }
  const source = pool.get('0')!;
  source.pkg.angles[0].offsetSeconds = 3;
  await expect(
    prepareReportPlaylist(selectReportScenes(pool, [pick])),
  ).rejects.toThrow();
});
it('does not mint missing identities or mix copied packages with the same identity', async () => {
  const old = await fixture();
  await expect(
    prepareReportPlaylist(selectReportScenes(await scan(old), [pick])),
  ).rejects.toThrow();
  await expect(
    readFile(join(old, '.metadata/package-id.json')),
  ).rejects.toMatchObject({ code: 'ENOENT' });
  const id = randomUUID();
  const pool = await scan(await fixture(id), await fixture(id));
  await expect(
    prepareReportPlaylist(
      selectReportScenes(pool, [pick, { ...pick, selectionKey: '1' }]),
    ),
  ).rejects.toThrow();
});

it('keeps one offline angle from changing the transferred camera order', async () => {
  const root = await fixture(randomUUID());
  await rm(join(root, 'videos/wide.mp4'));
  const pool = await scan(root);
  expect(pool.get('0')?.pkg.angles).toHaveLength(1);
  await expect(
    prepareReportPlaylist(selectReportScenes(pool, [pick])),
  ).rejects.toThrow('Incomplete Report angles');
});

it('retains the selected camera order and the original offsets across timelines, without accepting ambiguous picks', async () => {
  const root = await fixture(randomUUID());
  const file = join(root, '.metadata/config.json');
  const config = JSON.parse(await readFile(file, 'utf8'));
  const third = structuredClone(config.angles[0]);
  third.id = third.clips[0].id = 'third';
  third.relativePath = third.clips[0].relativePath = 'videos/third.mp4';
  config.angles.push(third);
  config.syncData.angleOffsets.push(2.5);
  await writeFile(join(root, third.relativePath), 'fixture');
  const before = JSON.stringify(config);
  await writeFile(file, before);
  let pool = await scan(root);
  for (const angleIndices of [
    undefined,
    [],
    [1, 1],
    [0, 1, 2],
    [3],
    [-1],
    [0.1],
    ['2'],
    [null],
    ['other.mp4'],
  ]) {
    expect(() =>
      selectReportScenes(pool, [{ ...pick, angleIndices }]),
    ).toThrow();
  }
  const grouped = { ...pick, asParallel: true };
  for (const invalid of [
    { ...grouped, asSequence: true },
    { ...grouped, angleIndices: [0, 1] },
    { ...pick, asParallel: 1 },
  ])
    expect(() => selectReportScenes(pool, [invalid])).toThrow();
  expect(() =>
    selectReportScenes(pool, [
      grouped,
      { ...pick, timeline: 1, angleIndices: [0] },
    ]),
  ).toThrow();
  const bundle = await prepareReportPlaylist(
    selectReportScenes(pool, [grouped]),
  );
  await bundle.verify();
  expect(bundle.items).toHaveLength(1);
  const entry = bundle.items[0];
  const paths = [entry.videoSource!, entry.videoSource2!];
  const descriptor = {
    ...entry.parallelViews,
    start: entry.startTime,
    end: entry.endTime,
  };
  expect(descriptor.count).toBe(3);
  const cameras = await reopenParallel(paths, descriptor);
  expect(cameras.map((c) => c.offsetSeconds)).toEqual([0, 1.25, 2.5]);
  await expect(
    reopenParallel([...paths].reverse(), descriptor),
  ).rejects.toThrow();
  await expect(
    reopenParallel(paths, { ...descriptor, end: 11 }),
  ).rejects.toThrow();
  await expect(
    reopenParallel(paths, { ...descriptor, fingerprint: '1'.repeat(64) }),
  ).rejects.toThrow();
  const clip = {
    id:entry.id, actionName:'Review', startTime:entry.startTime, endTime:entry.endTime,
    videoSource:paths[0], videoSource2:paths[1], sequenceViews:entry.parallelViews,
  };
  const frozen = await expandSequence([clip]);
  expect(frozen.clips.map(c=>c.videoSource)).toEqual([...paths, await realpath(join(root, third.relativePath))]);
  expect(new Set(frozen.clips.map(c=>c.id)).size).toBe(3);
  for (const part of frozen.clips) {
    expect(part).toMatchObject({startTime:clip.startTime,endTime:clip.endTime,angleType:'angle1'});
    expect(part.videoSource2).toBeUndefined();
    expect(part.sequenceViews).toBeUndefined();
  }
  await expect(expandSequence([clip, {...clip,videoSource2:paths[0]}])).rejects.toThrow();
  await writeFile(file, before.replace('2.5', '2.6'));
  // A change during the picker must fail the entire export. A plan already
  // frozen afterwards must never silently re-read the new camera clock.
  await expect(expandSequence([clip])).rejects.toThrow('同期比較');
  const sources = await preflightClipExport({
    sourcePath:paths[0], clips:frozen.clips, overlay:DEFAULT_CLIP_EXPORT_OVERLAY_SETTINGS,
  }, root, frozen.plans);
  expect(sources.map(v=>v.offsetSeconds ?? 0)).toEqual([0,1.25,2.5]);
  await expect(reopenParallel(paths, descriptor)).rejects.toThrow();
  await writeFile(file, before);
  expect(await reopenParallel(paths, descriptor)).toEqual(cameras);
  pool = await scan(root);
  const all = { ...pick, asSequence: true };
  for (const invalid of [
    { ...all, angleIndices: [1] },
    { ...pick, asSequence: 1 },
  ])
    expect(() => selectReportScenes(pool, [invalid])).toThrow();
  const sequence = await prepareReportPlaylist(
    selectReportScenes(pool, [all, { ...all, timeline: 1 }]),
  );
  await sequence.verify();
  expect(sequence.expandedScenes).toBe(2);
  expect(new Set(sequence.items.map((item) => item.timelineItemId)).size).toBe(
    6,
  );
  expect(sequence.items.map((i) => i.mediaReference?.mediaPath)).toEqual(
    ['wide', 'side', 'third', 'wide', 'side', 'third'].map(
      (n) => 'videos/' + n + '.mp4',
    ),
  );
  expect(
    sequence.items.every(
      (i) =>
        !i.videoSource2 &&
        i.startTime === 2 &&
        i.endTime === 3 &&
        i.sourceInstanceNumber === 2,
    ),
  ).toBe(true);
  const scene = { ...pick, angleIndices: [2, 0] };
  expect(() =>
    selectReportScenes(pool, [all, { ...scene, timeline: 1 }]),
  ).toThrow();
  expect(() =>
    selectReportScenes(pool, [
      scene,
      { ...pick, timeline: 1, angleIndices: [0, 2] },
    ]),
  ).toThrow();
  const plan = await prepareReportPlaylist(
    selectReportScenes(pool, [scene, { ...scene, timeline: 1 }]),
  );
  await plan.verify();
  expect(plan.items).toHaveLength(2);
  for (const item of plan.items) {
    expect(item.mediaReference?.mediaPath).toBe('videos/third.mp4');
    expect(item.mediaReference2?.mediaPath).toBe('videos/wide.mp4');
    expect((await readMediaTimeline(item.videoSource!))?.offsetSeconds).toBe(
      2.5,
    );
    expect((await readMediaTimeline(item.videoSource2!))?.offsetSeconds).toBe(
      0,
    );
    expect([item.startTime, item.endTime]).toEqual([2, 3]);
  }
  const single = await prepareReportPlaylist(
    selectReportScenes(pool, [{ ...pick, angleIndices: [1] }]),
  );
  expect(single.items[0].mediaReference?.mediaPath).toBe('videos/side.mp4');
  expect(single.items[0].videoSource2).toBeUndefined();
  expect(await readFile(file, 'utf8')).toBe(before);
  config.syncData.angleOffsets.pop();
  await writeFile(file, JSON.stringify(config));
  await expect(plan.verify()).rejects.toThrow();
  await expect(sequence.verify()).rejects.toThrow();
  const incomplete = await scan(root);
  expect(() => selectReportScenes(incomplete, [all])).toThrow();
});

it('allows explicit secondary-only or reversed cameras with their original offsets, never conflicting picks', async () => {
  const pool = await scan(await fixture(randomUUID()));
  const choose = (angleIndices: unknown) =>
    selectReportScenes(pool, [{ ...pick, angleIndices }]);
  for (const bad of [null, [], [2], [0, 0], [0, 1, 2], ['1']])
    expect(() => choose(bad)).toThrow();
  expect(() =>
    selectReportScenes(pool, [
      pick,
      { ...pick, timeline: 1, angleIndices: [1] },
    ]),
  ).toThrow();
  for (const pair of [[1], [1, 0]]) {
    const plan = await prepareReportPlaylist(choose(pair));
    await plan.verify();
    expect(plan.singleAngleScenes).toBe(pair.length === 1 ? 1 : 0);
    const [item] = plan.items;
    expect(item.mediaReference?.mediaPath).toBe('videos/side.mp4');
    expect((await readMediaTimeline(item.videoSource!))?.offsetSeconds).toBe(
      1.25,
    );
    expect(item.mediaReference2?.mediaPath).toBe(
      pair.length === 1 ? undefined : 'videos/wide.mp4',
    );
    expect([item.startTime, item.endTime]).toEqual([2, 3]);
  }
});

it('rejects a scene spanning an STPKG gap even when both endpoints have media', async () => {
  const root = await fixture(randomUUID());
  const file = join(root, '.metadata/config.json');
  const config = JSON.parse(await readFile(file, 'utf8'));
  const third = structuredClone(config.angles[0]);
  third.id = third.clips[0].id = 'third';
  third.relativePath = third.clips[0].relativePath = 'videos/third.mp4';
  config.angles.push(third);
  config.syncData.angleOffsets.push(0);
  await writeFile(join(root, third.relativePath), 'fixture');
  const all = { ...pick, asSequence: true };
  const wide = config.angles[1];
  wide.clips[0].durationSeconds = 2.25;
  const extra = {
    ...wide.clips[0],
    id: 'part2',
    timelineStartSeconds: 2.5,
    relativePath: 'videos/second.mp4',
  };
  wide.clips.push(extra);
  await writeFile(join(root, extra.relativePath), 'fixture');
  await writeFile(file, JSON.stringify(config));
  await expect(
    prepareReportPlaylist(selectReportScenes(await scan(root), [all])),
  ).rejects.toThrow();
  extra.timelineStartSeconds = 2.25;
  await writeFile(file, JSON.stringify(config));
  const plan = await prepareReportPlaylist(
    selectReportScenes(await scan(root), [all]),
  );
  expect(plan.items).toHaveLength(3);
  await plan.verify();
});
