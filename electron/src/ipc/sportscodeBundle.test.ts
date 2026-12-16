import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { listSportscodeBundleFiles } from './sportscodeBundle';

let work: string;
beforeEach(async () => {
  work = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), 'bundle-input-')),
  );
});
afterEach(async () => {
  await fs.rm(work, { recursive: true, force: true });
});
it('finds individual XML and media without merging timelines, reading native databases, or crossing nested packages', async () => {
  const root = path.join(work, 'Match.SCpkg');
  await fs.mkdir(path.join(root, 'other.scpkg'), { recursive: true });
  await fs.mkdir(path.join(root, 'media'));
  for (const name of [
    'a.xml',
    'b.xml',
    'media/First.mp4',
    'media/Second.mov',
    'native.timeline',
    'other.scpkg/hidden.xml',
    '.hidden.xml',
  ])
    await fs.writeFile(path.join(root, name), 'fixture');
  const result = await listSportscodeBundleFiles(root);
  expect(result.xml.sort()).toEqual(
    ['a.xml', 'b.xml'].map((n) => path.join(root, n)),
  );
  expect(result.movies.sort()).toEqual(
    ['media/First.mp4', 'media/Second.mov'].map((n) => path.join(root, n)),
  );
});
it('distinguishes raw native data from an XML interchange file', async () => {
  const root = path.join(work, 'Match.scpkg');
  await fs.mkdir(root);
  await fs.writeFile(path.join(root, 'native.timeline'), 'fixture');
  expect(await listSportscodeBundleFiles(root)).toEqual({
    xml: [],
    movies: [],
  });
  await expect(listSportscodeBundleFiles(work)).rejects.toThrow('.scpkg');
});

it('rejects ambiguous, incomplete or partly unsupported direct opens without changing explicit import', async () => {
  const source = path.join(work, 'Export.scpkg');
  await fs.mkdir(source);
  const inspect = () => listSportscodeBundleFiles(source, true);
  await fs.writeFile(path.join(source, 'a.xml'), 'xml');
  await expect(inspect()).rejects.toThrow('連続映像');
  await fs.writeFile(path.join(source, 'a.mp4'), 'movie');
  expect((await inspect()).movies).toHaveLength(1);
  for (const extra of ['second.xml', 'second.mov', 'native.timeline', '.hidden.xml']) {
    const file = path.join(source, extra);
    await fs.writeFile(file, 'extra');
    await expect(inspect()).rejects.toThrow();
    await fs.unlink(file);
  }
  const other = path.join(work, 'other');
  await fs.mkdir(other);
  await fs.symlink(other, path.join(source, 'alias'), 'junction');
  await expect(inspect()).rejects.toThrow('リンク');
  expect((await listSportscodeBundleFiles(source)).movies).toHaveLength(1);
});
