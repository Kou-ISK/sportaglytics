import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { type ReportSelection, selectReportScenes, prepareReportPlaylist } from './reportPlaylist';
import { readReportPackages } from './reportPackage';
// A zero-offset camera set needs a local picture check, never a generic probe.
import { runMediaProcess } from './mediaProcessRunner';
vi.mock('../mediaTools', () => ({ getFfprobePath: () => 'ffprobe' }));
vi.mock('./mediaProcessRunner', () => ({ runMediaProcess: vi.fn() }));
vi.mock('./packageMediaCompositionService', () => ({
  probeMedia: () => { throw Error('Unexpected media probe'); },
}));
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

it('bounds UTF-8 expanded output across mixed packages independently of input bytes', async () => {
  const { game, file, data } = await nativeGame();
  const working = await make('saved');
  const doc = JSON.parse(data);
  const row = doc.timeline.rows[0];
  row.name = '界'.repeat(3000);
  row.instances = Array.from({ length: 950 }, (_, index) => ({
    ...row.instances[0],
    uniqueId: String(index),
  }));
  await writeFile(file, JSON.stringify(doc));
  const local = path.join(working, 'timeline.json');
  const saved = JSON.parse(await readFile(local, 'utf8')).timelines[0].document;
  saved.instances[0].memo = 'a'.repeat(8 * 1024 * 1024);
  await writeFile(local, JSON.stringify(saved));
  for (const folder of [game, working])
    expect(await readReportPackages([folder])).toHaveLength(1);
  for (const order of [
    [game, working],
    [working, game],
  ])
    await expect(readReportPackages(order)).rejects.toThrow(
      'Report output limit',
    );
});
it('counts all metadata even when normalization discards fields', async () => {
  const { game, file, data } = await nativeGame();
  const working = await make('saved');
  const padding = 'a'.repeat(8 * 1024 * 1024);
  await writeFile(file, JSON.stringify({ ...JSON.parse(data), padding }));
  await writeFile(
    path.join(working, '.metadata/config.json'),
    JSON.stringify({ padding }),
  );
  await expect(readReportPackages([working, game])).rejects.toThrow(
    /メタデータ/,
  );
});
it('keeps counts for missing segments, never substitutes an undeclared movie, and leaves direct import strict', async () => {
  const { game, setStream, manifest } = await nativeGame();
  const { inspectNativeSportscodePackage } =
    await import('./sportscodeNativeProbe');
  await setStream({
    ...manifest,
    segments: [{ fileName: 'missing.mp4', offset: 0 }],
  });
  const [counts] = await readReportPackages([game]);
  expect(counts.angles).toEqual([]);
  expect(counts.timelines[0].document.instances).toHaveLength(1);
  await expect(inspectNativeSportscodePackage(game)).rejects.toThrow(
    /映像区間/,
  );
  await setStream({
    ...manifest,
    segments: [...manifest.segments, { fileName: 'missing.mp4', offset: 1 }],
  });
  expect((await readReportPackages([game]))[0].angles).toEqual([]);
  await setStream({
    ...manifest,
    segments: [
      { fileName: 'missing.mp4', offset: 0 },
      { fileName: '../missing.mp4', offset: 1 },
    ],
  });
  await expect(readReportPackages([game])).rejects.toThrow();
});
it
  .skipIf(process.platform === 'win32')
  .each(['Video', 'Video/Stream0000', 'Video/Stream0000/a.mp4'])(
  'rejects indirect media through %s',
  async (relative) => {
    const { game } = await nativeGame();
    const { rename, symlink } = await import('node:fs/promises');
    const member = path.join(game, relative),
      external = path.join(root, 'outside');
    await rename(member, external);
    await symlink(external, member);
    await expect(readReportPackages([game])).rejects.toThrow();
  },
);

it('keeps reserved-looking source IDs distinct from generated timeline IDs', async () => {
  const { game, data } = await nativeGame();
  const copy = JSON.parse(data);
  const row = copy.timeline.rows[0];
  row.instances.push({
    ...row.instances[0],
    uniqueId: 'st-multi:["First.SCTimeline","same"]',
    notes: 'reserved',
  });
  await writeFile(path.join(game, 'Second.SCTimeline'), JSON.stringify(copy));
  const read = async () =>
    (await readReportPackages([game]))[0].timelines.flatMap((t) =>
      t.document.instances.map((i) => i.id),
    );
  const ids = await read();
  expect(new Set(ids).size).toBe(3);
  expect(await read()).toEqual(ids);
});

it('bounds a repeated multibyte row name before expanding native instances', async () => {
  const { game, file, data } = await nativeGame();
  const doc = JSON.parse(data);
  const row = doc.timeline.rows[0];
  row.name = '層'.repeat(10000);
  row.instances = Array.from({ length: 600 }, (_, index) => ({
    ...row.instances[0],
    uniqueId: String(index),
  }));
  await writeFile(file, JSON.stringify(doc));
  await expect(readReportPackages([game])).rejects.toThrow('変換結果のサイズ');
});

it('limits folder selection to visible direct packages and rejects overflow atomically', async () => {
  const { reportFolder } = await import('./reportFolder');
  await mkdir(path.join(root,'nested','Other.stpkg'),{recursive:true});
  await mkdir(path.join(root,'.hidden.SCVideo'));
  await expect(reportFolder([root])).rejects.toThrow();
  const names = ['B.stpkg','A.SCVideo'].map(name=>path.join(root,name));
  for(const name of names) await mkdir(name);
  expect(await reportFolder([root])).toEqual(await Promise.all([...names].reverse().map(name => realpath(name))));
  await expect(reportFolder(names)).rejects.toThrow();
  await expect(reportFolder([names[0]])).rejects.toThrow();
  for(let n=0;n<14;n++) await mkdir(path.join(root,n+'.stpkg'));
  expect(await reportFolder([root])).toHaveLength(16);
  await mkdir(path.join(root,'overflow.SCVideo'));
  await expect(reportFolder([root])).rejects.toThrow();
});

it('rejects indirect folder members without reading their contents', async () => {
  const { reportFolder } = await import('./reportFolder');
  const { symlink } = await import('node:fs/promises');
  await mkdir(path.join(root,'source'));
  await symlink(path.join(root,'source'),path.join(root,'alias.SCVideo'),'junction');
  await expect(reportFolder([root])).rejects.toThrow();
});

it('uses the selected native camera pair, never the first stream as a substitute', async () => {
  const { game, file, data, manifest } = await nativeGame();
  for (const id of ['1', '2']) {
    const dir = path.join(game, 'Video', 'Stream000' + id);
    await mkdir(dir);
    await writeFile(path.join(dir, 'a.mp4'), 'camera' + id);
    await writeFile(
      path.join(dir, 'stream.json'),
      JSON.stringify({ ...manifest, id, name: 'View' }),
    );
  }
  const sources: ReportSelection = new Map();
  await readReportPackages([game], undefined, (pkg, root, verify) =>
    sources.set('game', { pkg, root, verify }),
  );
  const request = { selectionKey: 'game', timeline: 0, ids: ['same'], angleIndices: [2, 1] };
  const plan = await prepareReportPlaylist(selectReportScenes(sources, [request]));
  await plan.verify();
  expect(plan.items).toHaveLength(1);
  const [clip] = plan.items;
  expect(clip.videoSource).toBe(await realpath(path.join(game, 'Video', 'Stream0002', 'a.mp4')));
  const all = () => prepareReportPlaylist(selectReportScenes(sources, [
    {selectionKey:'game',timeline:0,ids:['same'],asSequence:true},
  ]));
  let short = true;
  vi.mocked(runMediaProcess).mockImplementation(async (_,args) => {
    expect(args.slice(2,6)).toEqual(['-protocol_whitelist','file','-f','mov']);
    const duration = short && args[args.length-1] === clip.videoSource ? '1' : '4';
    return {stdout:JSON.stringify({format:{duration:'4'},streams:[
      {codec_type:'video',start_time:'0',duration},
      {codec_type:'audio',start_time:'0',duration:'4'},
    ]}),stderr:''};
  });
  await expect(all()).rejects.toThrow('映像の先頭と長さ');
  short=false;
  const ordered=await all();
  await ordered.verify();
  expect(ordered.items.map(i=>path.basename(path.dirname(i.videoSource!))))
    .toEqual(['Stream0000','Stream0001','Stream0002']);
  expect(clip.videoSource2).toBe(await realpath(path.join(game, 'Video', 'Stream0001', 'a.mp4')));
  expect([clip.startTime, clip.endTime]).toEqual([1.25, 2]);
  expect(await readFile(file, 'utf8')).toBe(data);
  await writeFile(clip.videoSource!, 'changed after confirmation');
  await expect(plan.verify()).rejects.toThrow();
});

it('uses the confirmed native scene clock, rejects partial frames and rechecks every source', async () => {
  const { game, file, data, manifest, stream, setStream } = await nativeGame();
  await writeFile(path.join(stream, 'b.mp4'), 'second');
  await setStream({
    ...manifest,
    segments: [...manifest.segments, { fileName: 'b.mp4', offset: 101 }],
  });
  const doc = JSON.parse(data);
  const r = doc.timeline.rows[0];
  const interval = r.instances[0];
  r.instances = [
    interval,
    { ...interval, uniqueId: 'cross', startTime: 1.5, endTime: 2.5 },
    { ...interval, uniqueId: 'boundary', startTime: 2, endTime: 2.5 },
    { ...interval, uniqueId: 'end', startTime: 3.5, endTime: 4 },
    { ...interval, uniqueId: 'overrun', startTime: 3.5, endTime: 4.01 },
  ];
  const before = JSON.stringify(doc);
  await writeFile(file, before);
  const sources: ReportSelection = new Map();
  const preview = await import('./sportscodeContentClock');
  // Main passes the resolved package root to the media probe, even when
  // the selection uses a Windows short path or a macOS temp directory alias.
  const resolvedStream = await realpath(stream);
  const placement = vi
    .spyOn(preview, 'previewContentClock')
    .mockImplementation(async () => ({
      clock: {
        key: 'key',
        zeroUTC: '2026-01-01T00:00:00.000Z',
        intervals: ['0–2', '2–4'],
      },
      media: ['a.mp4', 'b.mp4'].map((basename, i) => ({
        id: 'view',
        name: 'View',
        clipId: 'c' + i,
        file: path.join(resolvedStream, basename),
        basename,
        sourceAudioMuted: false,
        placement: { timelineStartSeconds: 2 * i, durationSeconds: 2 },
      })),
    }));
  try {
    const open = (yes: boolean) =>
      readReportPackages(
        [game],
        async () => yes,
        (pkg, root, verify) => sources.set('game', { pkg, root, verify }),
      );
    const select = (...ids: string[]) =>
      selectReportScenes(sources, [{ selectionKey: 'game', timeline: 0, ids }]);
    await open(false);
    expect(() => select('same')).toThrow();
    await open(true);
    for (const bad of ['cross', 'overrun'])
      await expect(
        prepareReportPlaylist(select('same', bad)),
      ).rejects.toThrow();
    const expand = (...ids:string[])=>prepareReportPlaylist(selectReportScenes(sources,
      [{selectionKey:'game',timeline:0,ids,asSequence:true}]));
    await expect(expand('cross','overrun')).rejects.toThrow();
    const sequence=await expand('cross');
    expect(sequence.items.map(item=>[path.basename(item.videoSource!),item.startTime,item.endTime,item.sourceInstanceNumber])).toEqual([
      ['a.mp4',1.5,2,2],['b.mp4',0,0.5,2]]);
    expect(sequence.items.map(item=>JSON.parse(item.timelineItemId!)[3])).toEqual([
      {origin:0, start:1.5,end:2.5,angle:0,part:0,from:1.5,to:2},
      {origin:2, start:1.5,end:2.5,angle:0,part:1,from:2,to:2.5}]);
    expect(sequence.items[0].id).not.toEqual(sequence.items[1].id);
    const angles=sources.get('game')!.pkg.angles;
    const prior=angles[0];
    for(const start of [1.99,2.01]){
      angles[0]=structuredClone(prior);
      angles[0].clips[1].timelineStartSeconds=start;
      await expect(expand('same','cross')).rejects.toThrow();
    }
    angles[0]=prior;
    const plan = await prepareReportPlaylist(select('end', 'boundary', 'same'));
    expect(plan.shifted).toBe(2);
    expect(
      plan.items.map((i) => [
        path.basename(i.videoSource!),
        i.startTime,
        i.endTime,
        i.sourceInstanceNumber,
      ]),
    ).toEqual([
      ['a.mp4', 1.25, 2, 1],
      ['b.mp4', 0, 0.5, 3],
      ['b.mp4', 1.5, 2, 4],
    ]);
    expect(JSON.parse(plan.items[1].timelineItemId!)).toEqual([
      'report',
      0,
      'First.SCTimeline',
      { origin: 2, start: 2, end: 2.5 },
      'boundary',
    ]);
    await plan.verify();
    expect(await readFile(file, 'utf8')).toBe(before);
    const pkg = sources.get('game')!.pkg;
    const second = structuredClone(pkg.angles[0]);
    second.clips = [{ ...second.clips[0], durationSeconds: 4 }];
    pkg.angles.push(second);
    // A single flat Playlist clock cannot represent both file origins.
    await expect(prepareReportPlaylist(select('boundary'))).rejects.toThrow();
    const single = (index: number, id = 'boundary') =>
      prepareReportPlaylist(selectReportScenes(sources, [
        { selectionKey: 'game', timeline: 0, ids: [id], angleIndices: [index] },
      ]));
    await expect(single(0, 'cross')).rejects.toThrow();
    const left = await single(0);
    expect(left.items[0]).toMatchObject({ startTime: 0, endTime: 0.5 });
    expect(left.items[0].videoSource2).toBeUndefined();
    expect((await single(1)).items[0]).toMatchObject({ startTime: 2, endTime: 2.5 });
    pkg.angles.pop();
    await writeFile(path.join(stream, 'b.mp4'), 'changed');
    await expect(sequence.verify()).rejects.toThrow();
    await expect(left.verify()).rejects.toThrow();
    await expect(plan.verify()).rejects.toThrow();
  } finally {
    placement.mockRestore();
  }
});
