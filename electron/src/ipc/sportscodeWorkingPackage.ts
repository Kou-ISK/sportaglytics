import type { DirectXmlTimeline } from '../../../src/shared/timeline/sportscodeImport';
import { listSportscodeBundleFiles } from './sportscodeBundle';
import { createHash } from 'node:crypto';
import { listNativeSportscodePackageTimelines } from './sportscodeNativeProbe';
import { readSportscodeTimelineCollection } from './sportscodeTimelineCollection';
import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizePackagePath } from '../packageSessionRegistry';
import { isPathInside } from './packageMigrationTargets';
import {
  importNativeSportscodePackage,
  importSportscodePackage,
  isSportscodeImportRequest,
  readSportscodeXmlSource,
  previewNativeSportscodePackage,
  validTimelineNames,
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
  names: string[],
) => {
  // The selected timeline is UI state. Every timeline contributes to
  // revision identity, independent of which one was displayed first.
  if (names.length > 1 && !validTimelineNames(names))
    throw new Error(
      'タイムラインの名前と件数（最大256件）を確認してください。',
    );
  const timelineName = path.basename(preview.snapshot.timelinePath);
  const readRevision = async () =>
    (await readSportscodeTimelineCollection(source, timelineName, names)).hash;
  const revision = names.length > 1 ? await readRevision() : undefined;
  const original = revision
    ? hash([
        revision,
        preview.snapshot.mediaMetadataSha256,
        preview.snapshot.streams,
      ])
    : preview.fingerprint;
  const clockMetadata = preview.clock ? hash([original, preview.clock.key]) : original;
  const metadata = preview.sourceAudioMuted ? hash([clockMetadata, 'omit-muted-tracks']) : clockMetadata;
  const identity = await movieIdentities(preview.media);
  return {
    revision, readRevision, timelineName, identity,
    ...await destinationFor(profile, source, hash([source, metadata, identity])),
  };
};

async function destinationFor(profile: string, source: string, key: string) {
  const realProfile = await fs.realpath(profile);
  if (isPathInside(source, realProfile))
    throw new Error('元のパッケージの外に作業保存先が必要です。');
  // One full SHA-256 key keeps room for Windows' temporary directory and
  // the media/metadata children without discarding any identity bits.
  const parts = ['native-video-packages', key];
  const directory = path.join(realProfile, ...parts);
  const base = path
    .basename(source)
    .replace(/\.(?:scvideo|scpkg)$/i, '')
    .replace(/[<>:"|?*]/g, '_');
  const name = (Array.from(base).slice(0, 32).join('') || 'Match') + '.stpkg';
  const destination = path.join(directory, name);
  return { realProfile, parts, directory, name, destination };
}

export async function inspectXmlBundle(profile: string, root: string) {
  const { xml, movies } = await listSportscodeBundleFiles(root, true);
  const source = await fs.realpath(root);
  const videoPath = movies[0];
  if (!isPathInside(source, videoPath) || !isPathInside(source, xml[0]) ||
      (await fs.realpath(xml[0])) !== xml[0])
    throw new Error('元のパッケージ内の XML と映像を確認できません。');
  const timeline = await readSportscodeXmlSource(xml[0]);
  const revision = hash(['xml-v1', source, timeline.path, timeline.sha256,
    videoPath, await mediaIdentity(videoPath)]);
  return { timeline, videoPath, revision, ...await destinationFor(profile, source, revision) };
}

export async function openXmlWorkingPackage(
  profile: string,
  root: string,
  parsed: Omit<DirectXmlTimeline, 'document'> & { document: unknown },
): Promise<string> {
  const location = await inspectXmlBundle(profile, root);
  if (parsed.revision !== location.revision)
    throw new Error('読み込み中にパッケージが変更されました。');
  const unchanged = async () =>
    (await inspectXmlBundle(profile, root)).revision === location.revision;
  const request = {
      directory: location.directory,
      packageName: location.name,
      xmlPath: location.timeline.path,
      xmlSha256: location.timeline.sha256,
      videoPath: location.videoPath,
      document: parsed.document,
      sessionStart: parsed.sessionStart,
      offsetSeconds: 0,
      warnings: [],
  };
  if (!isSportscodeImportRequest(request))
    throw new Error('作業用のタイムラインを確認できません。');
  return prepareWorkingPackage(location, unchanged, async () => {
    await importSportscodePackage(request, unchanged);
  });
}
export async function savedNativeWorkingPackage(
  profile: string,
  source: string,
  preview: Preview,
  names: string[],
): Promise<string | null> {
  const { destination } = await workingLocation(
    profile,
    source,
    preview,
    names,
  );
  const stat = await fs
    .lstat(destination)
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
  if (!stat) return null;
  if (!stat.isDirectory() || (await fs.realpath(destination)) !== destination)
    throw new Error('ローカルの作業パッケージを開けません。');
  return destination;
}

export const existingSportscodeWorkingSession = async (
  profile: string,
  source: string,
  openPaths?: string[],
): Promise<string | null> => {
  if (!/\.(scvideo|scpkg)$/i.test(source) || openPaths?.length === 0)
    return null;
  const workingRoot = path.join(
    await fs.realpath(profile),
    'native-video-packages',
  );
  if (
    openPaths &&
    !openPaths.some((openPath) => isPathInside(workingRoot, openPath))
  )
    return null;
  try {
    if (/\.scpkg$/i.test(source)) {
      const { destination } = await inspectXmlBundle(profile, source);
      return openPaths?.includes(normalizePackagePath(destination)) &&
        (await fs.realpath(destination)) === destination
        ? destination
        : null;
    }
    // Resolve the current original again: its metadata or media may have
    // changed while a working package from an earlier revision is open.
    const { names } = await listNativeSportscodePackageTimelines(source);
    const preview = await previewNativeSportscodePackage(
      source,
      names[0],
      true,
    );
    const canonical = path.dirname(preview.snapshot.timelinePath);
    const { destination } = await workingLocation(
      profile,
      canonical,
      preview,
      names,
    );
    if (!openPaths) {
      return (await fs.lstat(destination)).isDirectory() &&
        (await fs.realpath(destination)) === destination
        ? destination
        : null;
    }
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
  names: string[] = [],
  audioChoice?: 'omit-muted-tracks',
): Promise<string> => {
  if (preview.sourceAudioMuted && !audioChoice)
    throw new Error('ミュート対象の作業コピーを確認してください。');
  const {
    revision,
    readRevision,
    timelineName,
    identity,
    realProfile,
    parts,
    directory,
    name,
    destination,
  } = await workingLocation(profile, source, preview, names);
  const mediaIsUnchanged = async () =>
    (!revision || (await readRevision()) === revision) &&
    hash(await movieIdentities(preview.media)) === hash(identity);
  return prepareWorkingPackage({ realProfile, parts, directory, name, destination }, mediaIsUnchanged, async () => {
      await importNativeSportscodePackage(
        {
          source,
          expectedFingerprint: preview.fingerprint,
          ...(revision ? { timelineName, retainTimelines: names } : {}),
          directory,
          packageName: name,
        },
        mediaIsUnchanged,
        ...(audioChoice ? [preview.clock?.key, audioChoice] as const :
          preview.clock ? [preview.clock.key] as const : [] as const),
      );
  });
};

async function prepareWorkingPackage(
  { realProfile, parts, destination }: Awaited<ReturnType<typeof destinationFor>>,
  mediaIsUnchanged: () => Promise<boolean>,
  create: () => Promise<void>,
): Promise<string> {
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
      await create();
    }
    if (!(await mediaIsUnchanged()))
      throw new Error(
        '読み込み中に元の映像またはタイムラインが変更されました。開き直してください。',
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
