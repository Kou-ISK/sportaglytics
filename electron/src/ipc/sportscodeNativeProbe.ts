import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { readBoundedSportscodeMetadata } from './readBoundedSportscodeMetadata';
import { convertSportscodeNativeTimeline } from '../../../src/shared/timeline/sportscodeNativeTimeline';

export class NativeSportscodeMediaMissing extends Error {}

const MAX_CHILDREN = 256;
const MAX_TIMELINE_BYTES = 16 * 1024 * 1024;
const MAX_METADATA_BYTES = 64 * 1024;
const MOVIE_EXTENSION = /\.(?:mov|mp4|m4v|webm)$/i;

const list = async (directory: string) => {
  const entries: Array<{ name: string; file: boolean; directory: boolean }> =
    [];
  for await (const item of await fs.opendir(directory)) {
    if (entries.length >= MAX_CHILDREN)
      throw new Error('Sportscode パッケージ内の項目が多すぎます。');
    entries.push({
      name: item.name,
      file: item.isFile() && !item.isSymbolicLink(),
      directory: item.isDirectory() && !item.isSymbolicLink(),
    });
  }
  return entries;
};

const readMetadata = async (file: string, limit: number): Promise<string> =>
  new TextDecoder('utf-8', { fatal: true }).decode(
    await readBoundedSportscodeMetadata(file, limit),
  );

const record = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) {
    throw new Error('Sportscode の映像情報を読み込めません。');
  }
  return v as Record<string, unknown>;
};

/**
 * Read only actual timelines, stream metadata and directory entries.
 * Do not follow stored locations or infer how to align clips across angles.
 */
const readNativePackageRoot = async (source: string) => {
  const stat = await fs.lstat(source);
  if (
    !/\.scvideo$/i.test(source) ||
    !stat.isDirectory() ||
    stat.isSymbolicLink()
  )
    throw new Error('フォルダ形式の .SCVideo を選択してください。');
  return await fs.realpath(source);
};

const nativeTimelineNames = (
  files: Awaited<ReturnType<typeof list>>,
): string[] => {
  const candidates = files.filter(({ name }) => /\.sctimeline$/i.test(name));
  if (!candidates.length || candidates.some((item) => !item.file))
    throw new Error('パッケージ直下の .SCTimeline ファイルを確認できません。');
  return candidates.map(({ name }) => name).sort((a, b) => a.localeCompare(b));
};

export const listNativeSportscodePackageTimelines = async (source: string) => {
  const root = await readNativePackageRoot(source);
  return { root, names: nativeTimelineNames(await list(root)) };
};

export const inspectNativeSportscodePackage = async (
  source: string,
  selectedTimeline?: string,
  report?: { read: typeof readMetadata },
) => {
  const root = await readNativePackageRoot(source);
  const files = await list(root);
  const names = nativeTimelineNames(files);
  if (selectedTimeline === undefined && names.length !== 1)
    throw new Error(
      '複数のタイムラインがあります。読み込む1件を選んでください。',
    );
  const timelineName = selectedTimeline ?? names[0];
  if (!names.includes(timelineName))
    throw new Error('選択したパッケージ直下のタイムラインを指定してください。');
  if (!files.some((x) => x.name === 'Video'))
    throw new NativeSportscodeMediaMissing('映像フォルダがありません。');
  if (!files.some((x) => x.name === 'Video' && x.directory))
    throw new Error('Sportscode パッケージ内に Video フォルダがありません。');

  const timelinePath = path.join(root, timelineName);
  if ((await fs.realpath(timelinePath)) !== timelinePath)
    throw new Error('選択したタイムラインがパッケージ直下にありません。');
  const read = report?.read ?? readMetadata;
  const timelineText = await read(timelinePath, MAX_TIMELINE_BYTES);
  const document = convertSportscodeNativeTimeline(timelineText);
  const videoDirectory = path.join(root, 'Video');
  const videoText = await read(
    path.join(videoDirectory, 'video.json'),
    MAX_METADATA_BYTES,
  );
  const video: unknown = JSON.parse(videoText);
  if (typeof record(video).id !== 'string')
    throw new Error('Sportscode の映像情報に識別子がありません。');
  const streams = (await list(videoDirectory))
    .filter((x) => /^Stream[0-9]{4}$/.test(x.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!streams.length || streams.some((x) => !x.directory))
    throw new Error('Sportscode の映像ストリームが見つかりません。');

  const inspectStream = async (stream: (typeof streams)[number]) => {
    const directory = path.join(videoDirectory, stream.name);
    const manifestText = await read(
      path.join(directory, 'stream.json'),
      MAX_METADATA_BYTES,
    );
    const manifest: unknown = JSON.parse(manifestText);
    const metadata = record(manifest);
    if (typeof metadata.id !== 'string' || typeof metadata.name !== 'string')
      throw new Error('Sportscode のストリーム識別子や名称が不正です。');
    const entries = await list(directory);
    const files = entries
      .filter((entry) => entry.file && MOVIE_EXTENSION.test(entry.name))
      .map((entry) => entry.name)
      .sort();
    if (
      metadata.isAudioMuted !== undefined &&
      typeof metadata.isAudioMuted !== 'boolean'
    )
      throw new Error('Sportscode の映像音声設定が不正です。');
    const segments = metadata.segments;
    if (segments !== undefined && !Array.isArray(segments))
      throw new Error('Sportscode の映像区間情報が不正です。');
    const declared = (segments ?? []).map((segment: unknown) => {
      const { fileName, offset } = record(segment);
      // Report can still count a timeline with offline media. An entry
      // that exists but is indirect or not a movie remains invalid.
      if (
        report &&
        typeof fileName === 'string' &&
        MOVIE_EXTENSION.test(fileName) &&
        !/[\\/:]/.test(fileName) &&
        !fileName.includes('\0') &&
        typeof offset === 'number' &&
        Number.isFinite(offset) &&
        !entries.some((entry) => entry.name === fileName)
      )
        return { basename: fileName, offset };
      if (
        !report &&
        streams.length === 1 &&
        Array.isArray(segments) &&
        segments.length === 1 &&
        metadata.isAudioMuted !== true &&
        files.length === 0 &&
        typeof fileName === 'string' &&
        MOVIE_EXTENSION.test(fileName) &&
        !/[/\\]/.test(fileName) &&
        offset === 0 &&
        !entries.some((entry) => entry.name === fileName)
      )
        throw new NativeSportscodeMediaMissing(
          '宣言された映像ファイルがありません。',
        );
      if (
        typeof fileName !== 'string' ||
        (report && fileName.includes(':')) ||
        fileName.includes('/') ||
        fileName.includes('\\') ||
        !files.includes(fileName) ||
        typeof offset !== 'number' ||
        !Number.isFinite(offset)
      )
        throw new Error('パッケージ内の映像区間を確認できません。');
      return { basename: fileName, offset };
    });
    if (
      new Set(declared.map((entry) => entry.basename)).size !== declared.length
    )
      throw new Error('Sportscode の映像区間が重複しています。');
    return {
      stream: {
        folder: stream.name,
        name: metadata.name,
        files,
        declared,
        ...(typeof metadata.isAudioMuted === 'boolean'
          ? { sourceAudioMuted: metadata.isAudioMuted }
          : {}),
      },
      manifestText,
    };
  };
  // Report shares one bounded reader across all selected games. Reserve the
  // next manifest only once the previous read has been charged.
  const inspectedStreams: Awaited<ReturnType<typeof inspectStream>>[] = [];
  if (report) {
    for (const stream of streams)
      inspectedStreams.push(await inspectStream(stream));
  } else {
    inspectedStreams.push(...(await Promise.all(streams.map(inspectStream))));
  }
  const mediaMetadata = [
    videoText,
    ...inspectedStreams.map(({ manifestText }) => manifestText),
  ];
  const metadataSha256 = createHash('sha256')
    .update(JSON.stringify([timelineText, ...mediaMetadata]))
    .digest('hex');
  return {
    document,
    timelinePath,
    metadataSha256,
    mediaMetadataSha256: createHash('sha256')
      .update(JSON.stringify(mediaMetadata))
      .digest('hex'),
    streams: inspectedStreams.map(({ stream }) => stream),
  };
};
