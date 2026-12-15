import { readTimelineCollection } from '../../../src/shared/timeline/timelineCollection';
import { validateTimelineDocumentData } from '../../../src/shared/timeline/timelineValidation';
import { MAX_PACKAGE_JSON_BYTES } from '../../../src/shared/packageJsonLimits';
import { createHash, randomUUID } from 'node:crypto';
import { constants, renameSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { captureMp4MimeType } from '../../../src/shared/liveCapture/mp4Codec';
import {
  MAX_PACKAGE_TIMELINE_CLIPS,
  MAX_PACKAGE_TIMELINE_SECONDS,
} from '../../../src/shared/media/packageMediaLimits';
import { getPackageSessionForPackagePath } from '../packageSessionRegistry';
import { reservePackageUpdates } from '../ipc/packageUpdateLeases';
import { isPackageCaptureActive } from './captureRegistry';

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const configMember = '.metadata/config.json';
function requireValid(condition: unknown): asserts condition {
  if (!condition)
    throw new Error('追加先の録画形式または保存状態を確認してください。');
}
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && !!value && !Array.isArray(value);
const number = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

async function identity(file: string, directory = false): Promise<string> {
  const stat = await fs.lstat(file, { bigint: true });
  requireValid(
    directory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1n,
  );
  requireValid((await fs.realpath(file)) === file);
  return [
    stat.dev,
    stat.ino,
    ...(directory ? [] : [stat.size, stat.mtimeNs, stat.ctimeNs]),
  ].join(':');
}

async function readDocument(
  file: string,
): Promise<{ data: unknown; stamp: string }> {
  const stamp = await identity(file);
  requireValid((await fs.stat(file)).size <= MAX_PACKAGE_JSON_BYTES);
  const bytes = await fs.readFile(file);
  requireValid(bytes.length <= MAX_PACKAGE_JSON_BYTES);
  const data: unknown = JSON.parse(bytes.toString('utf8'));
  return {
    data,
    stamp: stamp + ':' + createHash('sha256').update(bytes).digest('hex'),
  };
}

async function codec(file: string): Promise<string> {
  const handle = await fs.open(file, 'r');
  try {
    const buffer = new Uint8Array(65536);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return captureMp4MimeType(buffer.buffer.slice(0, bytesRead));
  } finally {
    await handle.close();
  }
}

function closed(root: string): void {
  requireValid(
    !getPackageSessionForPackagePath(root) && !isPackageCaptureActive(root),
  );
}

async function inspect(root: string, readCodecs: boolean) {
  requireValid(path.isAbsolute(root) && /\.stpkg$/i.test(root));
  const stamps = [
    await identity(root, true),
    await identity(path.join(root, '.metadata'), true),
    await identity(path.join(root, 'media'), true),
  ];
  const id = await readDocument(path.join(root, '.metadata/package-id.json'));
  const manifest = await readDocument(path.join(root, configMember));
  const timeline = await readDocument(path.join(root, 'timeline.json'));
  stamps.push(id.stamp, manifest.stamp, timeline.stamp);
  const config = manifest.data;
  requireValid(
    object(id.data) &&
      id.data.version === 1 &&
      typeof id.data.id === 'string' &&
      uuid.test(id.data.id),
  );
  requireValid(
    object(timeline.data) &&
      (timeline.data.version === 2 || timeline.data.version === 3),
  );
  if (!readTimelineCollection(timeline.data))
    validateTimelineDocumentData(timeline.data);
  requireValid(
    object(config) &&
      config.packageFormatVersion === 1 &&
      (config.schemaVersion === undefined || config.schemaVersion === 1) &&
      object(config.liveCapture) &&
      config.liveCapture.version === 1 &&
      config.liveCapture.phase === 'completed' &&
      typeof config.liveCapture.id === 'string' &&
      uuid.test(config.liveCapture.id) &&
      Array.isArray(config.angles) &&
      config.angles.length === 1,
  );
  const angle: unknown = config.angles[0];
  requireValid(
    object(angle) &&
      angle.sourceKind === 'local' &&
      typeof angle.name === 'string' &&
      !!angle.name.trim() &&
      angle.playbackFormat === 'fragmented-mp4' &&
      angle.role === 'primary' &&
      typeof angle.id === 'string' &&
      uuid.test(angle.id) &&
      angle.id === config.primaryAngleId &&
      !config.secondaryAngleId &&
      Array.isArray(angle.clips) &&
      angle.clips.length > 0 &&
      angle.clips.length <= MAX_PACKAGE_TIMELINE_CLIPS,
  );
  const clips: Array<{ file: string; start: number; duration: number }> = [];
  const ids = new Set<string>();
  const files = new Set<string>();
  let end = 0;
  let mime = '';
  for (const item of angle.clips) {
    const clip: unknown = item;
    requireValid(
      object(clip) &&
        clip.sourceKind === 'local' &&
        clip.gapBeforeSeconds === 0 &&
        typeof clip.id === 'string' &&
        !!clip.id.trim() &&
        !ids.has(clip.id) &&
        typeof clip.relativePath === 'string' &&
        !files.has(clip.relativePath) &&
        number(clip.timelineStartSeconds) &&
        number(clip.durationSeconds) &&
        clip.durationSeconds > 0 &&
        clip.timelineStartSeconds >= end - 0.000001,
    );
    requireValid(!clip.relativePath.includes('\\'));
    const parts = clip.relativePath.split('/');
    requireValid(
      parts[0] === 'media' &&
        ((parts.length === 4 &&
          parts[1] === angle.id &&
          /^take-\d+$/.test(parts[2])) ||
          (parts.length === 3 &&
            parts[1].startsWith('append-') &&
            uuid.test(parts[1].slice(7)))) &&
        /^segment-\d{6}\.mp4$/.test(parts[parts.length - 1]),
    );
    if (!clips.length)
      requireValid(
        angle.relativePath === clip.relativePath &&
          config.tightViewPath === clip.relativePath &&
          !config.wideViewPath,
      );
    const file = path.join(root, ...parts);
    stamps.push(await identity(file));
    if (readCodecs) {
      const declaration = await codec(file);
      if (mime) requireValid(declaration === mime);
      mime = declaration;
    }
    ids.add(clip.id);
    files.add(clip.relativePath);
    clips.push({
      file,
      start: clip.timelineStartSeconds,
      duration: clip.durationSeconds,
    });
    end = clip.timelineStartSeconds + clip.durationSeconds;
    requireValid(end <= MAX_PACKAGE_TIMELINE_SECONDS);
  }
  return {
    stamp: stamps.join('|'),
    config,
    angle,
    original: angle.clips,
    clips,
    end,
    mime,
    ids,
  };
}

export interface CaptureAppend {
  root: string;
  stage: string;
  checkStage: () => Promise<void>;
  bind: (sessionId: string) => Promise<void>;
  commit: (canCommit: () => boolean) => Promise<void>;
}

export async function prepareCaptureAppend(
  root: string,
): Promise<CaptureAppend> {
  closed(root);
  const base = await inspect(root, true);
  await fs.access(path.join(root, configMember), constants.W_OK);
  for (const member of ['.metadata', 'media'])
    await fs.access(path.join(root, member), constants.W_OK);
  closed(root);
  const token = randomUUID();
  const stage = path.join(path.dirname(root), 'Additional-' + token + '.stpkg');
  let pinned: { stamp: string; sessionId: string } | undefined;
  const stageIdentity = async (): Promise<string> => {
    const timeline = await readDocument(path.join(stage, 'timeline.json'));
    requireValid(
      JSON.stringify(timeline.data) ===
        JSON.stringify({ version: 2, rows: [], instances: [] }),
    );
    return [
      await identity(stage, true),
      await identity(path.join(stage, '.metadata'), true),
      await identity(path.join(stage, 'media'), true),
      (await readDocument(path.join(stage, '.metadata/package-id.json'))).stamp,
      timeline.stamp,
    ].join('|');
  };
  const bind = async (sessionId: string): Promise<void> => {
    requireValid(!pinned && uuid.test(sessionId));
    pinned = { sessionId, stamp: await stageIdentity() };
  };
  const checkStage = async (): Promise<void> => {
    requireValid(pinned && (await stageIdentity()) === pinned.stamp);
    const { data } = await readDocument(path.join(stage, configMember));
    requireValid(
      object(data) &&
        (data.liveCapture === undefined ||
          (object(data.liveCapture) &&
            data.liveCapture.id === pinned.sessionId)),
    );
  };
  const commit = async (canCommit: () => boolean): Promise<void> => {
    const release = reservePackageUpdates([root, stage]);
    const fresh = 'append-' + token;
    const directory = path.join(root, 'media', fresh);
    const temporary = path.join(root, '.metadata', fresh + '.tmp');
    const written: string[] = [];
    let created = false;
    try {
      closed(root);
      requireValid(canCommit() && !getPackageSessionForPackagePath(stage));
      requireValid(pinned && (await stageIdentity()) === pinned.stamp);
      const addition = await inspect(stage, true);
      requireValid(
        object(addition.config.liveCapture) &&
          addition.config.liveCapture.id === pinned.sessionId,
      );
      requireValid(
        addition.mime === base.mime &&
          base.clips.length + addition.clips.length <=
            MAX_PACKAGE_TIMELINE_CLIPS &&
          base.end + (addition.end - addition.clips[0].start) <=
            MAX_PACKAGE_TIMELINE_SECONDS,
      );
      requireValid((await inspect(root, false)).stamp === base.stamp);
      await fs.mkdir(directory);
      created = true;
      const clips = [...base.original];
      for (const [index, clip] of addition.clips.entries()) {
        const name = 'segment-' + String(index).padStart(6, '0') + '.mp4';
        const file = path.join(directory, name);
        const id = token + '-' + index;
        requireValid(!base.ids.has(id) && canCommit());
        await fs.copyFile(clip.file, file, constants.COPYFILE_EXCL);
        written.push(file);
        clips.push({
          id,
          sourceKind: 'local',
          relativePath: 'media/' + fresh + '/' + name,
          timelineStartSeconds:
            base.end + (clip.start - addition.clips[0].start),
          durationSeconds: clip.duration,
          gapBeforeSeconds: 0,
        });
      }
      const next = { ...base.config, angles: [{ ...base.angle, clips }] };
      const encoded = JSON.stringify(next);
      requireValid(Buffer.byteLength(encoded) <= MAX_PACKAGE_JSON_BYTES);
      await fs.writeFile(temporary, encoded, { flag: 'wx', mode: 0o600 });
      written.push(temporary);
      requireValid((await inspect(stage, false)).stamp === addition.stamp);
      requireValid((await inspect(root, false)).stamp === base.stamp);
      closed(root);
      requireValid(canCommit() && !getPackageSessionForPackagePath(stage));
      // No await between checking the session registry and the single commit point.
      renameSync(temporary, path.join(root, configMember));
      // Nothing after publication may roll it back or remove published media.
      const owner = pinned;
      await stageIdentity()
        .then(async (stamp) => {
          if (
            stamp === owner.stamp &&
            !getPackageSessionForPackagePath(stage) &&
            (await inspect(stage, false)).stamp === addition.stamp
          )
            await cleanStage(stage, addition.clips);
        })
        .catch(() => undefined);
    } catch (error) {
      for (const file of written) await fs.unlink(file).catch(() => undefined);
      if (created) await fs.rmdir(directory).catch(() => undefined);
      throw error;
    } finally {
      release();
    }
  };
  return { root, stage, bind, checkStage, commit };
}

// Remove only the files created for this recording, never unknown contents.
async function cleanStage(
  stage: string,
  clips: { file: string }[],
): Promise<void> {
  const takes = new Set(clips.map((clip) => path.dirname(clip.file)));
  const remove = async (file: string): Promise<void> => {
    await identity(file);
    await fs.unlink(file);
  };
  for (const { file } of clips) await remove(file);
  for (const take of takes) {
    await remove(path.join(take, 'segments.csv'));
    await fs.rmdir(take);
  }
  for (const input of new Set([...takes].map((take) => path.dirname(take))))
    await fs.rmdir(input);
  await fs.rmdir(path.join(stage, 'media'));
  for (const item of [
    configMember,
    '.metadata/package-id.json',
    'timeline.json',
  ])
    await remove(path.join(stage, item));
  await fs.rmdir(path.join(stage, '.metadata'));
  await fs.rmdir(stage);
}
