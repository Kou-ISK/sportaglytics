import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { normalizePackagePath } from '../packageSessionRegistry';
import {
  openSportscodeWorkingPackage,
  inspectXmlBundle,
  openXmlWorkingPackage,
  existingSportscodeWorkingSession,
} from './sportscodeWorkingPackage';
import {
  importNativeSportscodePackage,
  previewNativeSportscodePackage,
} from './sportscodeImportService';

vi.mock(import('./sportscodeImportService'), async (original) => ({
  ...(await original()),
  importNativeSportscodePackage: vi.fn(),
  previewNativeSportscodePackage: vi.fn(),
}));

let root: string;
let profile: string;
let source: string;
let video: string;
const preview = (fingerprint: string) =>
  ({
    snapshot: { timelinePath: path.join(source, 'Match.SCTimeline') },
    videoPath: video,
    media: [{ file: video }],
    fingerprint,
  }) as Awaited<ReturnType<typeof previewNativeSportscodePackage>>;

beforeEach(async () => {
  vi.resetAllMocks();
  root = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), 'working-scvideo-')),
  );
  profile = path.join(root, 'profile');
  source = path.join(root, 'Original.SCVideo');
  video = path.join(source, 'match.mp4');
  await fs.mkdir(profile);
  await fs.mkdir(source);
  await fs.writeFile(path.join(source, 'Match.SCTimeline'), 'fixture');
  await fs.writeFile(video, 'fixture movie');
  vi.mocked(importNativeSportscodePackage).mockImplementation(
    async (request) => {
      const location = path.join(request.directory, request.packageName);
      await fs.mkdir(location);
      await fs.writeFile(
        path.join(location, 'timeline.json'),
        'original timeline',
      );
      return {} as Awaited<ReturnType<typeof importNativeSportscodePackage>>;
    },
  );
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

it('shares concurrent opens, preserves the edited working revision, and focuses only its owner', async () => {
  const initial = preview('a'.repeat(64));
  vi.mocked(previewNativeSportscodePackage).mockResolvedValue(initial);
  const [first, second] = await Promise.all([
    openSportscodeWorkingPackage(profile, source, initial),
    openSportscodeWorkingPackage(profile, source, initial),
  ]);
  expect(first).toBe(second);
  const relative = path.relative(profile, first).split(path.sep);
  expect(relative).toHaveLength(3);
  // A saved v0.39 single-angle document must keep its original working key.
  const stat = await fs.lstat(video, { bigint: true });
  const key = [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].map(
    String,
  );
  expect(relative[1]).toBe(
    createHash('sha256')
      .update(JSON.stringify([source, initial.fingerprint, key]))
      .digest('base64url'),
  );
  expect(importNativeSportscodePackage).toHaveBeenCalledTimes(1);
  await fs.writeFile(path.join(first, 'timeline.json'), 'edited');
  expect(await openSportscodeWorkingPackage(profile, source, initial)).toBe(
    first,
  );
  expect(await fs.readFile(path.join(first, 'timeline.json'), 'utf8')).toBe(
    'edited',
  );
  const registered = normalizePackagePath(first);
  if (process.platform === 'win32') expect(registered).not.toBe(first);
  expect(
    await existingSportscodeWorkingSession(profile, source, [registered]),
  ).toBe(first);
  expect(
    await existingSportscodeWorkingSession(profile, source, [
      registered + '.other',
    ]),
  ).toBeNull();
  expect(
    await existingSportscodeWorkingSession(profile, source, []),
  ).toBeNull();
  expect(await fs.readFile(video, 'utf8')).toBe('fixture movie');
});

it('keeps earlier edits when either native metadata or the selected movie changes', async () => {
  const native = preview('a'.repeat(64));
  const first = await openSportscodeWorkingPackage(profile, source, native);
  await fs.writeFile(path.join(first, 'timeline.json'), 'earlier edits');
  const next = preview('b'.repeat(64));
  vi.mocked(previewNativeSportscodePackage).mockResolvedValue(next);
  expect(
    await existingSportscodeWorkingSession(profile, source, [first]),
  ).toBeNull();
  const second = await openSportscodeWorkingPackage(profile, source, next);
  await fs.writeFile(video, 'new movie with different length');
  expect(
    await existingSportscodeWorkingSession(
      profile,
      source,
      [first, second].map(normalizePackagePath),
    ),
  ).toBeNull();
  const third = await openSportscodeWorkingPackage(profile, source, next);
  expect(new Set([first, second, third]).size).toBe(3);
  expect(await fs.readFile(path.join(first, 'timeline.json'), 'utf8')).toBe(
    'earlier edits',
  );
});

it('never creates working files inside the original, and does not replace a damaged working path', async () => {
  const originalFiles = await fs.readdir(source);
  const native = preview('a'.repeat(64));
  await expect(
    openSportscodeWorkingPackage(source, source, native),
  ).rejects.toThrow('元のパッケージの外');
  expect(await fs.readdir(source)).toEqual(originalFiles);
  const dest = await openSportscodeWorkingPackage(profile, source, native);
  await fs.rename(dest, dest + '.backup');
  await fs.writeFile(dest, 'do not replace');
  await expect(
    openSportscodeWorkingPackage(profile, source, native),
  ).rejects.toThrow('作業パッケージ');
  expect(await fs.readFile(dest, 'utf8')).toBe('do not replace');
  expect(importNativeSportscodePackage).toHaveBeenCalledTimes(1);
});

it('keys a multi-angle working session by every movie, including a secondary-only revision', async () => {
  const native = preview('b'.repeat(64));
  const other = path.join(source, 'side.mp4');
  await fs.writeFile(other, 'side');
  native.media.push({ ...native.media[0], file: other });
  vi.mocked(previewNativeSportscodePackage).mockResolvedValue(native);
  const open = () => openSportscodeWorkingPackage(profile, source, native);
  const first = await open();
  const owners = [normalizePackagePath(first)];
  expect(await existingSportscodeWorkingSession(profile, source, owners)).toBe(
    first,
  );
  const check = vi.mocked(importNativeSportscodePackage).mock.calls[0][1]!;
  expect(await check()).toBe(true);
  await fs.writeFile(other, 'changed side only');
  expect(await check()).toBe(false);
  expect(
    await existingSportscodeWorkingSession(profile, source, owners),
  ).toBeNull();
  expect(await open()).not.toBe(first);
  expect(await fs.readFile(path.join(first, 'timeline.json'), 'utf8')).toBe(
    'original timeline',
  );
  await fs.unlink(other);
  await expect(open()).rejects.toThrow();
});

it('shares all timelines across initial selections but isolates inactive edits and rejects unreadable siblings', async () => {
  const names = ['Match.SCTimeline', 'Other.SCTimeline'];
  const write = (index: number, name: string) =>
    fs.writeFile(
      path.join(source, names[index]),
      JSON.stringify({
        timeline: {
          uniqueId: name,
          rows: [
            {
              rowNum: 0,
              uniqueId: 'row',
              name,
              color: '#332211',
              instances: [],
            },
          ],
        },
      }),
    );
  await write(0, 'A');
  await write(1, 'B');
  const first = preview('a'.repeat(64));
  const other = preview('b'.repeat(64));
  other.snapshot.timelinePath = path.join(source, names[1]);
  const open = () =>
    openSportscodeWorkingPackage(profile, source, first, names);
  const working = await openSportscodeWorkingPackage(
    profile,
    source,
    other,
    names,
  );
  expect(importNativeSportscodePackage).toHaveBeenCalledWith(
    expect.objectContaining({
      timelineName: names[1],
      retainTimelines: names,
      expectedFingerprint: other.fingerprint,
    }),
    expect.any(Function),
  );
  expect(await open()).toBe(working);
  vi.mocked(previewNativeSportscodePackage).mockResolvedValue(first);
  expect(await existingSportscodeWorkingSession(profile, source)).toBe(working);
  await write(1, 'C');
  expect(await existingSportscodeWorkingSession(profile, source)).toBeNull();
  expect(await open()).not.toBe(working);
  await fs.writeFile(path.join(source, names[1]), 'broken');
  await expect(open()).rejects.toThrow();
  expect(importNativeSportscodePackage).toHaveBeenCalledTimes(2);
});

it('keys XML-backed work by canonical source, XML bytes and movie identity before materialization', async () => {
  const bundle = path.join(root, 'Match.scpkg');
  const xml = path.join(bundle, 'export.xml');
  const movie = path.join(bundle, 'recording.mp4');
  await fs.mkdir(bundle);
  await fs.writeFile(xml, '<file/>');
  await fs.writeFile(movie, 'one');
  const preview = () => inspectXmlBundle(profile, bundle);
  const original = await preview();
  await fs.writeFile(xml, '<file />');
  const updated = await preview();
  expect(updated.destination).not.toBe(original.destination);
  await fs.writeFile(movie, 'replacement');
  expect((await preview()).destination).not.toBe(updated.destination);
  await expect(openXmlWorkingPackage(profile, bundle, {
    revision: updated.revision, document: {}, sessionStart: null,
  })).rejects.toThrow('変更');
  expect(await fs.readdir(profile)).toEqual([]);
  await expect(inspectXmlBundle(bundle, bundle)).rejects.toThrow('保存先');
});
