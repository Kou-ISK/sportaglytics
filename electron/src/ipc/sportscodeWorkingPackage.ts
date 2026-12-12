import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizePackagePath } from '../packageSessionRegistry';
import { isPathInside } from './packageMigrationTargets';
import {
  importNativeSportscodePackage,
  previewNativeSportscodePackage,
} from './sportscodeImportService';

type Preview = Awaited<ReturnType<typeof previewNativeSportscodePackage>>;

const hash = (values: unknown): string =>
  createHash('sha256').update(JSON.stringify(values)).digest('base64url');
const preparing = new Map<string, Promise<string>>();

const mediaIdentity = async (file: string): Promise<string[]> => {
  const stat = await fs.lstat(file, { bigint: true });
  if (!stat.isFile() || (await fs.realpath(file)) !== file)
    throw new Error('元のパッケージ内の映像を確認できません。');
  return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].map(
    String,
  );
};

// Preserve the v0.39 single-angle key. Multi-angle revisions depend on
// every movie in manifest order, including changes outside the primary.
const movieIdentities = async (media: Preview['media']) => {
  const identities = await Promise.all(
    media.map(({ file }) => mediaIdentity(file)),
  );
  return identities.length === 1 ? identities[0] : identities;
};

const workingLocation = async (
  profile: string,
  source: string,
  preview: Preview,
) => {
  const metadata = preview.fingerprint;
  const identity = await movieIdentities(preview.media);
  const realProfile = await fs.realpath(profile);
  if (isPathInside(source, realProfile))
    throw new Error('元のパッケージの外に作業保存先が必要です。');
  // One full SHA-256 key keeps room for Windows' temporary directory and
  // the media/metadata children without discarding any identity bits.
  const parts = ['native-video-packages', hash([source, metadata, identity])];
  const directory = path.join(realProfile, ...parts);
  const base = path
    .basename(source)
    .replace(/\.scvideo$/i, '')
    .replace(/[<>:"|?*]/g, '_');
  const name = (Array.from(base).slice(0, 32).join('') || 'Match') + '.stpkg';
  const destination = path.join(directory, name);
  return {
    metadata,
    identity,
    realProfile,
    parts,
    directory,
    name,
    destination,
  };
};

export const existingSportscodeWorkingSession = async (
  profile: string,
  source: string,
  openPaths: string[],
): Promise<string | null> => {
  if (!/\.scvideo$/i.test(source) || !openPaths.length) return null;
  const workingRoot = path.join(
    await fs.realpath(profile),
    'native-video-packages',
  );
  if (!openPaths.some((openPath) => isPathInside(workingRoot, openPath)))
    return null;
  try {
    // Resolve the current original again: its metadata or media may have
    // changed while a working package from an earlier revision is open.
    const preview = await previewNativeSportscodePackage(source);
    const canonical = path.dirname(preview.snapshot.timelinePath);
    const { destination } = await workingLocation(profile, canonical, preview);
    // The session registry stores canonical paths, lowercased on Windows.
    const ownerPath = normalizePackagePath(destination);
    return openPaths.includes(ownerPath) ? destination : null;
  } catch {
    // The normal open path will present the existing selection or error UI.
    return null;
  }
};

/** The selected source remains read-only; subsequent opens load the saved working timeline. */
export const openSportscodeWorkingPackage = async (
  profile: string,
  source: string,
  preview: Preview,
): Promise<string> => {
  const {
    metadata,
    identity,
    realProfile,
    parts,
    directory,
    name,
    destination,
  } = await workingLocation(profile, source, preview);
  const mediaIsUnchanged = async () =>
    hash(await movieIdentities(preview.media)) === hash(identity);
  const pending = preparing.get(destination);
  if (pending) return pending;
  const open = async (): Promise<string> => {
    let parent = realProfile;
    for (const part of parts) {
      parent = path.join(parent, part);
      await fs
        .mkdir(parent, { mode: 0o700 })
        .catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'EEXIST') throw error;
        });
      if (
        !(await fs.lstat(parent)).isDirectory() ||
        (await fs.realpath(parent)) !== parent
      )
        throw new Error('ローカルの作業保存先を確認できません。');
    }
    const existing = await fs
      .lstat(destination)
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return null;
        throw error;
      });
    if (existing) {
      if (!existing.isDirectory() || existing.isSymbolicLink())
        throw new Error('ローカルの作業パッケージを開けません。');
    } else {
      await importNativeSportscodePackage(
        {
          source,
          expectedFingerprint: metadata,
          directory,
          packageName: name,
        },
        mediaIsUnchanged,
      );
    }
    if (!(await mediaIsUnchanged()))
      throw new Error(
        '読み込み中に元の映像が変更されました。開き直してください。',
      );
    return destination;
  };
  const result = open();
  preparing.set(destination, result);
  try {
    return await result;
  } finally {
    preparing.delete(destination);
  }
};
