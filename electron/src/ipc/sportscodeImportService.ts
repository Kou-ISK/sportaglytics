import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { PackageDatas } from '../../../src/renderer';
import type {
  NativeSportscodeImportRequest,
  SportscodeImportRequest,
  SportscodeXmlSource,
} from '../../../src/shared/timeline/sportscodeImport';
import { validateTimelineDocumentData } from '../../../src/shared/timeline/timelineValidation';
import { createPackage } from './packageCreationService';
import { inspectPackageCompatibility } from './packageCompatibilityValidation';
import { checkMigrationCapacity } from './packageSourceSnapshot';
import { isPlainObject } from './ipcPayloadGuards';
import { writeTextFileAtomically } from './atomicTextFile';
import { inspectNativeSportscodePackage } from './sportscodeNativeProbe';
import { readBoundedSportscodeMetadata } from './readBoundedSportscodeMetadata';
import { stripSportscodeLegacyTimelineProlog } from '../../../src/shared/timeline/sportscodeLegacyEnvelope';

const MAX_XML_BYTES = 16 * 1024 * 1024;
const text = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= 32768 &&
  !value.includes('\0');

export const isSportscodeImportRequest = (
  value: unknown,
): value is SportscodeImportRequest => {
  if (
    !isPlainObject(value) ||
    !text(value.xmlPath) ||
    !text(value.videoPath) ||
    !text(value.directory) ||
    !text(value.packageName) ||
    typeof value.xmlSha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.xmlSha256) ||
    typeof value.offsetSeconds !== 'number' ||
    !Number.isFinite(value.offsetSeconds) ||
    Math.abs(value.offsetSeconds) > 86400 ||
    (value.sessionStart !== null && typeof value.sessionStart !== 'string') ||
    !Array.isArray(value.warnings) ||
    value.warnings.length > 100 ||
    !value.warnings.every(
      (warning: unknown) =>
        typeof warning === 'string' && warning.length <= 2048,
    )
  )
    return false;
  const isLegacy = /\.tlcodes$/i.test(value.xmlPath);
  const recorded = value.legacyTimelineDurationSeconds;
  if (
    isLegacy
      ? !path.isAbsolute(value.xmlPath) ||
        !path.isAbsolute(value.videoPath) ||
        value.offsetSeconds !== 0 ||
        value.sessionStart !== null ||
        typeof recorded !== 'number' ||
        !Number.isFinite(recorded) ||
        recorded <= 0 ||
        recorded > 86400
      : recorded !== undefined
  )
    return false;
  try {
    validateTimelineDocumentData(value.document);
  } catch {
    return false;
  }
  if (
    !isPlainObject(value.document) ||
    value.document.version !== 2 ||
    !Array.isArray(value.document.instances) ||
    !Array.isArray(value.document.rows)
  )
    return false;
  const rowNames = new Set(
    value.document.rows.map((row: unknown) =>
      isPlainObject(row) ? row.name : null,
    ),
  );
  return (
    value.document.instances.every(
      (item: unknown) =>
        isPlainObject(item) &&
        typeof item.memo === 'string' &&
        rowNames.has(item.actionName) &&
        (!isLegacy ||
          (typeof recorded === 'number' &&
            Number(item.endTime) <= recorded &&
            Array.isArray(item.labels) &&
            item.labels.length === 0)),
    ) && Buffer.byteLength(JSON.stringify(value.document)) <= MAX_XML_BYTES
  );
};

export const readSportscodeXmlSource = async (
  xmlPath: string,
): Promise<SportscodeXmlSource> => {
  const legacy = /\.tlcodes$/i.test(xmlPath);
  if (!legacy && !/\.xml$/i.test(xmlPath))
    throw new Error('Sportscodeから書き出した.xmlを選択してください。');
  if (legacy && !path.isAbsolute(xmlPath))
    throw new Error(
      '旧Sportscodeタイムラインをファイル選択から指定してください。',
    );
  const stat = await fs.lstat(xmlPath);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_XML_BYTES)
    throw new Error(
      'XMLまたは.TLCodesはシンボリックリンクでない16MiB以下のファイルを選択してください。',
    );
  const bytes = await readBoundedSportscodeMetadata(xmlPath, MAX_XML_BYTES);
  const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const content = legacy
    ? stripSportscodeLegacyTimelineProlog(decoded)
    : decoded;
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(content))
    throw new Error('外部参照や実体宣言を含むXMLには対応していません。');
  return {
    path: xmlPath,
    text: content,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    ...(legacy ? { format: 'legacy-tlcodes' as const } : {}),
  };
};

const contains = (parent: string, candidate: string): boolean => {
  const relative = path.relative(parent, candidate);
  return (
    relative === '' ||
    (relative !== '..' &&
      !relative.startsWith('..' + path.sep) &&
      !path.isAbsolute(relative))
  );
};

const assertOutsideNativePackage = (
  source: string,
  destination: string,
): void => {
  let directory = path.dirname(source);
  while (directory !== path.dirname(directory)) {
    if (
      /\.(?:scvideo|scpkg|sczip|stpkg)$/i.test(directory) &&
      contains(directory, destination)
    )
      throw new Error('元のパッケージの外に保存先を選択してください。');
    directory = path.dirname(directory);
  }
};

const exists = async (file: string): Promise<boolean> => {
  try {
    await fs.lstat(file);
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return false;
    throw error;
  }
};

/** Only a validated staging package becomes visible at the destination. Source files are read only. */
export const importSportscodePackage = async (
  request: SportscodeImportRequest,
): Promise<PackageDatas> => {
  if (!isSportscodeImportRequest(request))
    throw new Error('Sportscode読み込みの指定が不正です。');
  const xml = await readSportscodeXmlSource(request.xmlPath);
  if (xml.sha256 !== request.xmlSha256)
    throw new Error('XMLが選択後に変更されました。選び直してください。');
  return commitSportscodeCopy({
    ...request,
    sourcePath: request.xmlPath,
    provenance:
      xml.format === 'legacy-tlcodes'
        ? {
            format: 'legacy-tlcodes',
            timelineName: path.basename(request.xmlPath),
            timelineSha256: xml.sha256,
            videoName: path.basename(request.videoPath),
            reportedDurationSeconds: request.legacyTimelineDurationSeconds,
            warnings: request.warnings,
          }
        : {
            format: 'xml-edit-list',
            xmlName: path.basename(request.xmlPath),
            xmlSha256: xml.sha256,
            videoName: path.basename(request.videoPath),
            offsetSeconds: request.offsetSeconds,
            sessionStart: request.sessionStart,
            warnings: request.warnings,
          },
    sourceIsUnchanged: async () =>
      (await readSportscodeXmlSource(request.xmlPath)).sha256 === xml.sha256,
  });
};

const fingerprintNativePackage = ({
  timelinePath,
  metadataSha256,
  streams,
}: Awaited<ReturnType<typeof inspectNativeSportscodePackage>>) =>
  createHash('sha256')
    .update(JSON.stringify([timelinePath, metadataSha256, streams]))
    .digest('hex');

export const isNativeSportscodeImportRequest = (
  request: unknown,
): request is NativeSportscodeImportRequest =>
  isPlainObject(request) &&
  text(request.source) &&
  path.isAbsolute(request.source) &&
  text(request.directory) &&
  path.isAbsolute(request.directory) &&
  text(request.packageName) &&
  typeof request.expectedFingerprint === 'string' &&
  /^[a-f0-9]{64}$/.test(request.expectedFingerprint) &&
  (request.acceptOriginalAudio === undefined ||
    typeof request.acceptOriginalAudio === 'boolean');

export const previewNativeSportscodePackage = async (source: string) => {
  const snapshot = await inspectNativeSportscodePackage(source);
  const stream = snapshot.streams[0];
  if (
    snapshot.streams.length !== 1 ||
    stream.files.length !== 1 ||
    stream.declared.length !== 1 ||
    stream.declared[0].offset !== 0
  )
    throw new Error('1アングル・開始位置0秒の連続映像のみ直接読み込めます。');
  const basename = stream.declared[0].basename;
  const root = path.dirname(snapshot.timelinePath);
  const directory = path.join(root, 'Video', stream.folder);
  const videoPath = path.join(directory, basename);
  if ((await fs.realpath(videoPath)) !== videoPath)
    throw new Error('パッケージ外を参照する映像は読み込めません。');
  return {
    snapshot,
    basename,
    videoPath,
    fingerprint: fingerprintNativePackage(snapshot),
  };
};

/** Import only a single continuous in-package video declared at timeline zero. */
export const importNativeSportscodePackage = async (
  request: NativeSportscodeImportRequest,
): Promise<PackageDatas> => {
  if (!isNativeSportscodeImportRequest(request))
    throw new Error('Sportscode読み込みの指定が不正です。');
  const { snapshot, basename, videoPath, fingerprint } =
    await previewNativeSportscodePackage(request.source);
  if (request.expectedFingerprint !== fingerprint)
    throw new Error('パッケージが選択後に変更されました。選び直してください。');
  const sourceAudioMuted = snapshot.streams[0]?.sourceAudioMuted === true;
  if (sourceAudioMuted && request.acceptOriginalAudio !== true)
    throw new Error(
      '元のミュート設定は引き継げません。音声付きでコピーするか確認してください。',
    );
  return commitSportscodeCopy({
    directory: request.directory,
    packageName: request.packageName,
    document: snapshot.document,
    sourcePath: snapshot.timelinePath,
    videoPath,
    provenance: {
      format: 'native-scvideo',
      timelineName: path.basename(snapshot.timelinePath),
      packageFingerprint: fingerprint,
      videoName: basename,
      ...(sourceAudioMuted ? { sourceAudioMuted: true } : {}),
    },
    sourceIsUnchanged: async () =>
      fingerprintNativePackage(
        await inspectNativeSportscodePackage(request.source),
      ) === fingerprint && (await fs.realpath(videoPath)) === videoPath,
  });
};

interface SportscodeCopyInput {
  document: SportscodeImportRequest['document'];
  directory: string;
  packageName: string;
  sourcePath: string;
  legacyTimelineDurationSeconds?: number;
  videoPath: string;
  provenance: Record<string, unknown>;
  sourceIsUnchanged: () => Promise<boolean>;
}

const commitSportscodeCopy = async (
  request: SportscodeCopyInput,
): Promise<PackageDatas> => {
  if (!/\.(mp4|mov|m4v|webm)$/i.test(request.videoPath))
    throw new Error('対応するローカル映像を明示的に選択してください。');
  const videoStat = await fs.lstat(request.videoPath);
  if (!videoStat.isFile() || videoStat.isSymbolicLink())
    throw new Error('映像ファイルを確認できません。');
  const videoRealPath = await fs.realpath(request.videoPath);
  const directory = await fs.realpath(request.directory);
  if (
    directory
      .split(path.sep)
      .some((part) => /\.(scvideo|scpkg|sczip)$/i.test(part))
  )
    throw new Error('元のパッケージの外に保存先を選択してください。');
  assertOutsideNativePackage(await fs.realpath(request.sourcePath), directory);
  assertOutsideNativePackage(videoRealPath, directory);
  const packageName = /\.stpkg$/i.test(request.packageName)
    ? request.packageName
    : `${request.packageName}.stpkg`;
  if (
    path.basename(packageName) !== packageName ||
    packageName === '.stpkg' ||
    /[\\/:*?"<>|]/.test(packageName)
  )
    throw new Error('パッケージ名が不正です。');
  const destination = path.join(directory, packageName);
  if (await exists(destination))
    throw new Error('同名のパッケージがあります。別の名前を指定してください。');
  await checkMigrationCapacity(
    directory,
    videoStat.size + Buffer.byteLength(JSON.stringify(request.document)),
  );
  const staging = await fs.mkdtemp(
    path.join(directory, '.sportaglytics-import-'),
  );
  try {
    const result = await createPackage(
      staging,
      packageName,
      [
        {
          id: 'sportscode-video',
          name: 'Imported video',
          role: 'primary',
          clips: [
            {
              id: 'sportscode-source',
              sourceKind: 'local',
              source: videoRealPath,
              gapBeforeSeconds: 0,
            },
          ],
        },
      ],
      {
        actionList: request.document.rows.map((row) => row.name),
        sportscodeImport: request.provenance,
      },
    );
    const duration = result.angles[0]?.clips[0]?.durationSeconds;
    if (
      duration === undefined ||
      !Number.isFinite(duration) ||
      request.document.instances.some((item) => item.endTime > duration)
    )
      throw new Error(
        '場面の時刻が選択した映像の長さを超えています。映像と秒数補正を確認してください。',
      );
    if (
      request.legacyTimelineDurationSeconds !== undefined &&
      Math.abs(duration - request.legacyTimelineDurationSeconds) > 0.125
    )
      throw new Error(
        '選択した映像の長さが旧タイムラインの記録と異なります。元映像を選び直してください。',
      );
    await writeTextFileAtomically(
      result.timelinePath,
      JSON.stringify(request.document),
    );
    const stagedPackage = path.dirname(result.timelinePath);
    const compatibility = await inspectPackageCompatibility(stagedPackage);
    if (compatibility.needsMigration || compatibility.missingMedia.length)
      throw new Error('作成したプロジェクトの検証に失敗しました。');
    const currentVideo = await fs.lstat(request.videoPath);
    if (
      currentVideo.size !== videoStat.size ||
      currentVideo.mtimeMs !== videoStat.mtimeMs ||
      currentVideo.ino !== videoStat.ino ||
      currentVideo.dev !== videoStat.dev ||
      currentVideo.isSymbolicLink() ||
      !(await request.sourceIsUnchanged())
    )
      throw new Error(
        '読み込み中に元ファイルが変更されました。再試行してください。',
      );
    if (await exists(destination))
      throw new Error(
        '同名のパッケージが作成されました。別の名前を指定してください。',
      );
    await fs.rename(stagedPackage, destination);
    const movePath = (file: string): string =>
      contains(stagedPackage, file)
        ? path.join(destination, path.relative(stagedPackage, file))
        : file;
    return {
      ...result,
      timelinePath: movePath(result.timelinePath),
      metaDataConfigFilePath: movePath(result.metaDataConfigFilePath),
      tightViewPath: movePath(result.tightViewPath),
      wideViewPath: result.wideViewPath ? movePath(result.wideViewPath) : null,
      angles: result.angles.map((angle) => ({
        ...angle,
        absolutePath: movePath(angle.absolutePath),
        clips: angle.clips.map((clip) => ({
          ...clip,
          absolutePath: clip.absolutePath
            ? movePath(clip.absolutePath)
            : undefined,
        })),
      })),
    };
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
};
