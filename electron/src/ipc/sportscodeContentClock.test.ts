import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readContentDate } from './sportscodeContentClock';
import { runMediaProcess } from './mediaProcessRunner';
import {
  previewNativeSportscodePackage,
  importNativeSportscodePackage,
} from './sportscodeImportService';
import {
  openSportscodeWorkingPackage,
  existingSportscodeWorkingSession,
} from './sportscodeWorkingPackage';
import { selectSportscodeBundle } from './sportscodeBundleDialog';
import type { BrowserWindow } from 'electron';

const prompt = vi.hoisted(() => vi.fn());
vi.mock('electron', () => ({
  app: { getPath: () => profile },
  dialog: { showMessageBox: prompt },
}));
vi.mock('../mediaTools', () => ({ getFfprobePath: () => 'ffprobe', getFfmpegPath: () => 'ffmpeg' }));
vi.mock('./mediaProcessRunner', () => ({ runMediaProcess: vi.fn() }));

let root: string, source: string, profile: string;
let dates: Record<string, string>;
let copiedDuration: number;
const selected = {} as BrowserWindow;
const preview = () => previewNativeSportscodePackage(source, undefined, true);
const open = () => selectSportscodeBundle(selected, source);
beforeEach(async () => {
  vi.clearAllMocks();
  root = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), 'scclock-')),
  );
  source = path.join(root, 'Pair.SCVideo');
  profile = path.join(root, 'profile');
  await fs.mkdir(profile);
  copiedDuration = 6;
  dates = {
    A: '2026-02-01T00:00:00.005+0900',
    B: '2026-01-31T15:00:06.005Z',
    C: '2026-01-31T10:00:01.005-05:00',
    D: '2026-01-31T15:00:08.005Z',
  };
  for (const [i, names] of [
    ['A', 'B'],
    ['C', 'D'],
  ].entries()) {
    const folder = path.join(source, 'Video', 'Stream000' + i);
    await fs.mkdir(folder, { recursive: true });
    for (const name of names)
      await fs.writeFile(path.join(folder, name + '.mp4'), 'fixture ' + name);
    await fs.writeFile(
      path.join(folder, 'stream.json'),
      JSON.stringify({
        id: String(i),
        name: 'same',
        segments: names.map((n, j) => ({
          fileName: n + '.mp4',
          offset: j ? 2 : 999,
        })),
      }),
    );
  }
  await fs.writeFile(path.join(source, 'Video/video.json'), '{"id":"test"}');
  await fs.writeFile(
    path.join(source, 'Game.SCTimeline'),
    JSON.stringify({
      timeline: {
        uniqueId: 't',
        rows: [
          {
            rowNum: 0,
            uniqueId: 'r',
            name: 'Check',
            color: '#123456',
            instances: [
              {
                uniqueId: 'i',
                startTime: 12.25,
                endTime: 14,
                notes: 'end',
                labels: [],
              },
            ],
          },
        ],
      },
    }),
  );
  vi.mocked(runMediaProcess).mockImplementation(async (_, args) => {
    const date = dates[path.basename(args[args.length - 1])[0]];
    const duration = args.includes('-show_format') ? copiedDuration : 6;
    return {
      stderr: '',
      stdout: JSON.stringify({
        format: {
          duration: String(duration),
          tags: {
            'com.apple.quicktime.creationdate': date,
            creation_time: '2001-01-01T00:00:00Z',
          },
        },
        streams: [
          {
            codec_type: 'video',
            start_time: '0.000',
            duration: String(duration),
          },
        ],
      }),
    };
  });
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});
it('requires a calendrical, unambiguous timestamp with an explicit offset', () => {
  for (const value of [
    '2026-02-29T11:00:00Z',
    '2026-01-01T00:00:00',
    '2026-02-01T00:00:00-0000',
    '2026-02-01T00:00:00+14:30',
    '2026-02-01T00:00:00.0001Z',
    null,
  ])
    expect(() => readContentDate(value)).toThrow();
  expect(readContentDate('2024-02-29T00:00:00+14:00')).toBe(
    Date.parse('2024-02-28T10:00:00Z'),
  );
});
it('only offers the clock on direct open, never from an import payload; cancel leaves no copy', async () => {
  const { fingerprint } = await preview();
  await expect(
    importNativeSportscodePackage({
      source,
      packageName: 'copy',
      directory: profile,
      expectedFingerprint: fingerprint,
    }),
  ).rejects.toThrow('分割映像');
  prompt.mockResolvedValueOnce({ response: 0 });
  expect(await open()).toBeNull();
  expect(prompt).toHaveBeenCalledWith(
    selected,
    expect.objectContaining({
      defaultId: 0,
      cancelId: 0,
      detail: expect.stringContaining('1〜7秒、8〜14秒'),
    }),
  );
  expect(await fs.readdir(profile)).toEqual([]);
});
it('retains all source clips, placement and edits, and isolates a changed restart', async () => {
  prompt.mockResolvedValueOnce({ response: 1 });
  const saved = (await open())!.workingPackagePath!;
  const config = JSON.parse(
    await fs.readFile(path.join(saved, '.metadata/config.json'), 'utf8'),
  );
  expect(config.sportscodeImport).toMatchObject({
    angleCount: 2,
    alignment: { zeroUTC: '2026-01-31T15:00:00.005Z' },
  });
  expect(config.angles[1].clips).toMatchObject([
    { timelineStartSeconds: 1, gapBeforeSeconds: 1 },
    { timelineStartSeconds: 8, gapBeforeSeconds: 1 },
  ]);
  const timeline = path.join(saved, 'timeline.json');
  const doc = JSON.parse(await fs.readFile(timeline, 'utf8'));
  expect(doc.instances[0]).toMatchObject({ startTime: 12.25, endTime: 14 });
  doc.instances[0].memo = 'saved';
  await fs.writeFile(timeline, JSON.stringify(doc));
  expect((await open())?.workingPackagePath).toBe(saved);
  expect(prompt).toHaveBeenCalledTimes(1);
  const restart = path.join(source, 'Video/Stream0001/D.mp4');
  expect(await fs.readFile(restart, 'utf8')).toBe('fixture D');
  await fs.appendFile(restart, ' changed');
  expect(await existingSportscodeWorkingSession(profile, source)).toBeNull();
  expect(await fs.readFile(timeline, 'utf8')).toContain('saved');
});
it('rejects changed metadata between confirmation and commit, and mismatched staged lengths', async () => {
  const plan = await preview();
  dates.D = '2026-01-31T15:00:09.005Z';
  await expect(
    openSportscodeWorkingPackage(profile, source, plan),
  ).rejects.toThrow('変更');
  copiedDuration = 5;
  await expect(
    openSportscodeWorkingPackage(profile, source, await preview()),
  ).rejects.toThrow('配置');
  expect(await existingSportscodeWorkingSession(profile, source)).toBeNull();
});
it.each([
  '',
  '2026-01-31T14:00:03Z',
  '2026-01-31T15:00:06Z',
  '2026-02-01T15:00:00Z',
])(
  'does not use offset, creation_time or file order on ambiguous clock %s',
  async (value) => {
    dates.D = value;
    await expect(open()).rejects.toThrow('配置');
    expect(prompt).not.toHaveBeenCalled();
    expect(await fs.readdir(profile)).toEqual([]);
  },
);
it('rejects a common blackout independently of a mute setting', async () => {
  dates.B = '2026-01-31T15:00:08.005Z';
  await expect(open()).rejects.toThrow('全アングル');
  await mutePrimary();
  await expect(open()).rejects.toThrow('全アングル');
  expect(prompt).not.toHaveBeenCalled();
});

async function mutePrimary() {
  const file = path.join(source, 'Video/Stream0000/stream.json');
  await fs.writeFile(
    file,
    JSON.stringify({
      ...JSON.parse(await fs.readFile(file, 'utf8')),
      isAudioMuted: true,
    }),
  );
}

it('requires separate explicit mute and time confirmation before any split working copy', async () => {
  await mutePrimary();
  const plan = await preview();
  expect(plan.sourceAudioMuted).toBe(true);
  await expect(openSportscodeWorkingPackage(profile, source, plan)).rejects.toThrow('ミュート');
  prompt.mockResolvedValueOnce({response:0});
  expect(await open()).toBeNull();
  expect(prompt).toHaveBeenCalledWith(selected,expect.objectContaining({
    buttons:['キャンセル','対象を無音にして開く'], defaultId:0,cancelId:0,
    detail:expect.stringMatching(/Stream0000.*same/),
  }));
  expect(prompt.mock.calls[0][1].detail).not.toContain('Stream0001');
  prompt.mockResolvedValueOnce({response:1}).mockResolvedValueOnce({response:0});
  expect(await open()).toBeNull();
  expect(prompt.mock.calls[2][1].detail).toContain('UTC');
  expect(await fs.readdir(profile)).toEqual([]);
});

it('aborts after consent if media cannot be verified, with no audible fallback or partial package', async () => {
  await mutePrimary();
  const original = path.join(source, 'Video/Stream0000/A.mp4');
  const before = await fs.readFile(original);
  prompt.mockResolvedValueOnce({response:1}).mockResolvedValueOnce({response:1});
  await expect(open()).rejects.toThrow('ミュート');
  expect(await existingSportscodeWorkingSession(profile,source)).toBeNull();
  const entries = await fs.readdir(profile,{recursive:true});
  expect(entries.find(p => /stpkg|sportaglytics-import/.test(p))).toBeUndefined();
  expect(await fs.readFile(original)).toEqual(before);
});

it('checks even inactive timeline events against the end of the last angle', async () => {
  const text = await fs.readFile(path.join(source, 'Game.SCTimeline'), 'utf8');
  const other = JSON.parse(text);
  other.timeline.uniqueId = 'other';
  other.timeline.rows[0].instances[0].endTime = 14.01;
  await fs.writeFile(
    path.join(source, 'Other.SCTimeline'),
    JSON.stringify(other),
  );
  const plan = await previewNativeSportscodePackage(
    source,
    'Game.SCTimeline',
    true,
  );
  await expect(
    openSportscodeWorkingPackage(profile, source, plan, [
      'Game.SCTimeline',
      'Other.SCTimeline',
    ]),
  ).rejects.toThrow('終了時刻');
  expect(await existingSportscodeWorkingSession(profile, source)).toBeNull();
  expect(await fs.readFile(path.join(source, 'Game.SCTimeline'), 'utf8')).toBe(
    text,
  );
});

it('Report requires explicit clock consent and keeps separate angles, gaps and original timeline time', async () => {
  const { readReportPackages } = await import('./reportPackage');
  const cancel = vi.fn(async () => false);
  const [counts] = await readReportPackages([source], cancel);
  expect(cancel).toHaveBeenCalledWith('選択 1/1 · ' + JSON.stringify(source), expect.objectContaining({ zeroUTC: '2026-01-31T15:00:00.005Z' }));
  expect(counts.angles).toEqual([]);
  const [game] = await readReportPackages([source], async () => true);
  expect(game.angles.map(a => a.clips.map(c => c.timelineStartSeconds))).toEqual([[0, 6], [1, 8]]);
  expect(game.timelines[0].document.instances[0].startTime).toBe(12.25);
  expect(game.angles[1].clips[1].source).toMatch(/Stream0001\/D.mp4$/);
  dates.D = dates.C;
  cancel.mockClear();
  expect((await readReportPackages([source], cancel))[0].angles).toEqual([]);
  expect(cancel).not.toHaveBeenCalled();
});

it('separates consent for identically named games and never exposes the parent path in report titles', async () => {
  const { readReportPackages } = await import('./reportPackage');
  const other = path.join(root, 'second', 'Pair.SCVideo');
  await fs.cp(source, other, { recursive: true });
  const prompts: string[] = [];
  const results = await readReportPackages([source, other], async title => {
    prompts.push(title);
    return prompts.length === 2;
  });
  expect(prompts).toEqual(['選択 1/2 · ' + JSON.stringify(source), '選択 2/2 · ' + JSON.stringify(other)]);
  expect(results.map(game => game.title)).toEqual(['Pair.SCVideo', 'Pair.SCVideo']);
  expect(results.map(game => game.angles.length)).toEqual([0, 2]);
});

it('rejects a stale clock when the previous game changes during a later confirmation', async () => {
  const { readReportPackages } = await import('./reportPackage');
  const other = path.join(root, 'second', 'Pair.SCVideo');
  await fs.cp(source, other, { recursive: true });
  let prompts = 0;
  await expect(readReportPackages([source, other], async () => {
    if (++prompts === 2) await fs.writeFile(path.join(source, 'Video/Stream0000/A.mp4'), 'changed synthetic media');
    return true;
  })).rejects.toThrow('Report source changed');
});
