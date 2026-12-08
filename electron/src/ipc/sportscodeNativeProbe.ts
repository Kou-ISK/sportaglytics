import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { convertSportscodeNativeTimeline } from '../../../src/shared/timeline/sportscodeNativeTimeline';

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

const readMetadata = async (file: string, limit: number) => {
  const checked = await fs.lstat(file);
  if (!checked.isFile() || checked.isSymbolicLink() || checked.size > limit)
    throw new Error('Sportscodeのメタデータを安全に読み込めません。');
  const handle = await fs.open(file, 'r');
  try {
    const opened = await handle.stat();
    // Node 22.12 on Windows can return no device ID for lstat while fstat
    // has the volume ID. A nonzero matching inode, kind, size and mtime
    // remain mandatory in that case. See the Windows 2025 stat fixture.
    const deviceMatches =
      opened.dev === checked.dev ||
      (process.platform === 'win32' &&
        checked.dev === 0 &&
        opened.dev !== 0 &&
        checked.ino !== 0);
    if (
      !opened.isFile() ||
      opened.size !== checked.size ||
      !deviceMatches ||
      opened.ino !== checked.ino ||
      opened.mtimeMs !== checked.mtimeMs
    )
      throw new Error('Sportscodeのメタデータが変更されました。');
    const data = Buffer.alloc(opened.size + 1);
    let read = 0;
    while (read < data.length) {
      const { bytesRead } = await handle.read(
        data,
        read,
        data.length - read,
        read,
      );
      if (bytesRead === 0) break;
      read += bytesRead;
    }
    if (
      read !== opened.size ||
      (await handle.stat()).mtimeMs !== opened.mtimeMs
    )
      throw new Error('Sportscodeのメタデータが変更されました。');
    return new TextDecoder('utf-8', { fatal: true }).decode(
      data.subarray(0, read),
    );
  } finally {
    await handle.close();
  }
};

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
  if (!files.some((x) => x.name === 'Video' && x.directory))
    throw new Error('Sportscode パッケージ内に Video フォルダがありません。');

  const timelinePath = path.join(root, timelineName);
  if ((await fs.realpath(timelinePath)) !== timelinePath)
    throw new Error('選択したタイムラインがパッケージ直下にありません。');
  const timelineText = await readMetadata(timelinePath, MAX_TIMELINE_BYTES);
  const document = convertSportscodeNativeTimeline(timelineText);
  const videoDirectory = path.join(root, 'Video');
  const videoText = await readMetadata(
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

  const inspectedStreams = await Promise.all(
    streams.map(async (stream) => {
      const directory = path.join(videoDirectory, stream.name);
      const manifestText = await readMetadata(
        path.join(directory, 'stream.json'),
        MAX_METADATA_BYTES,
      );
      const manifest: unknown = JSON.parse(manifestText);
      const metadata = record(manifest);
      if (typeof metadata.id !== 'string' || typeof metadata.name !== 'string')
        throw new Error('Sportscode のストリーム識別子や名称が不正です。');
      const files = (await list(directory))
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
        if (
          typeof fileName !== 'string' ||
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
        new Set(declared.map((entry) => entry.basename)).size !==
        declared.length
      )
        throw new Error('Sportscode の映像区間が重複しています。');
      return {
        stream: {
          folder: stream.name,
          name: metadata.name,
          files,
          declared,
          ...(metadata.isAudioMuted === true
            ? { sourceAudioMuted: true as const }
            : {}),
        },
        manifestText,
      };
    }),
  );
  const metadataSha256 = createHash('sha256')
    .update(
      JSON.stringify([
        timelineText,
        videoText,
        ...inspectedStreams.map(({ manifestText }) => manifestText),
      ]),
    )
    .digest('hex');
  return {
    document,
    timelinePath,
    metadataSha256,
    streams: inspectedStreams.map(({ stream }) => stream),
  };
};
