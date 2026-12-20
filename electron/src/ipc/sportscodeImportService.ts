import { stageMutedAngles } from './sportscodeMutedAngles';
import { stageMovieEdits } from './sportscodeStageEdits';
import {
  PlacementError,
  previewContentClock,
  type ContentPlacement,
} from './sportscodeContentClock';
import { convertSportscodeNativeTimeline } from '../../../src/shared/timeline/sportscodeNativeTimeline';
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
import type { PackageAnglePayload } from './packageTypes';
import { writeTextFileAtomically } from './atomicTextFile';
import {
  inspectNativeSportscodePackage,
  NativeSportscodeMediaMissing,
} from './sportscodeNativeProbe';
import { readSportscodeTimelineCollection } from './sportscodeTimelineCollection';
import type { TimelineCollection } from '../../../src/shared/timeline/timelineCollection';
import { readBoundedSportscodeMetadata } from './readBoundedSportscodeMetadata';
import { stripSportscodeLegacyTimelineProlog } from '../../../src/shared/timeline/sportscodeLegacyEnvelope';

const MAX_XML_BYTES = 16 * 1024 * 1024;
const text = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= 32768 &&
  !value.includes('\0');

export const validTimelineNames = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length >= 2 &&
  value.length <= 256 &&
  value.every(
    (name: unknown) => text(name) && /^[^\\/]+\.sctimeline$/i.test(name),
  ) &&
  new Set(value).size === value.length;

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
  if (
    /\.sctimeline$/i.test(value.xmlPath) &&
    (!path.isAbsolute(value.xmlPath) ||
      !path.isAbsolute(value.videoPath) ||
      value.offsetSeconds !== 0 ||
      value.sessionStart !== null)
  )
    return false;
  if (
    value.retainTimelines !== undefined &&
    (!/\.sctimeline$/i.test(value.xmlPath) ||
      !/\.scvideo$/i.test(path.dirname(value.xmlPath)) ||
      !validTimelineNames(value.retainTimelines) ||
      !value.retainTimelines.includes(path.basename(value.xmlPath)))
  )
    return false;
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
  const native = /\.sctimeline$/i.test(xmlPath);
  if (!legacy && !native && !/\.xml$/i.test(xmlPath))
    throw new Error('Sportscodeから書き出した.xmlを選択してください。');
  if ((native || legacy) && !path.isAbsolute(xmlPath))
    throw new Error(
      'Sportscodeタイムラインをファイル選択から指定してください。',
    );
  const stat = await fs.lstat(xmlPath);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_XML_BYTES)
    throw new Error(
      'タイムラインはシンボリックリンクでない16MiB以下のファイルを選択してください。',
    );
  const bytes = await readBoundedSportscodeMetadata(xmlPath, MAX_XML_BYTES);
  const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const content = legacy
    ? stripSportscodeLegacyTimelineProlog(decoded)
    : decoded;
  if (!native && /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(content))
    throw new Error('外部参照や実体宣言を含むXMLには対応していません。');
  return {
    path: xmlPath,
    text: content,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    ...(legacy ? { format: 'legacy-tlcodes' as const } : {}),
    ...(native ? { format: 'native-sctimeline' as const } : {}),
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
  revisionMatches?: () => Promise<boolean>,
): Promise<PackageDatas> => {
  if (!isSportscodeImportRequest(request))
    throw new Error('Sportscode読み込みの指定が不正です。');
  const xml = await readSportscodeXmlSource(request.xmlPath);
  if (xml.sha256 !== request.xmlSha256)
    throw new Error(
      'タイムラインが選択後に変更されました。選び直してください。',
    );
  const readCollection = async () => {
    if (!request.retainTimelines) return undefined;
    const root = path.dirname(xml.path);
    const active = path.basename(xml.path);
    // Reconfirm the same missing-media condition that offered this route.
    try {
      await inspectNativeSportscodePackage(root, active);
    } catch (error) {
      if (!(error instanceof NativeSportscodeMediaMissing)) throw error;
      return readSportscodeTimelineCollection(
        root,
        active,
        request.retainTimelines,
      );
    }
    throw new Error(
      'パッケージの映像情報が変更されました。選び直してください。',
    );
  };
  const retained = await readCollection();
  return commitSportscodeCopy({
    ...request,
    collection: retained?.collection,
    document:
      xml.format === 'native-sctimeline'
        ? convertSportscodeNativeTimeline(xml.text)
        : request.document,
    sourcePath: request.xmlPath,
    media: [
      {
        id: 'sportscode-video',
        name: 'Imported video',
        clipId: 'sportscode-source',
        file: request.videoPath,
      },
    ],
    provenance: xml.format
      ? {
          format: xml.format,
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
      (await readSportscodeXmlSource(request.xmlPath)).sha256 === xml.sha256 &&
      (!retained || (await readCollection())?.hash === retained.hash) &&
      (!revisionMatches || (await revisionMatches())),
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
  (request.timelineName === undefined ||
    (text(request.timelineName) &&
      /^[^\\/]+\.sctimeline$/i.test(request.timelineName))) &&
  (request.retainTimelines === undefined ||
    (request.timelineName !== undefined &&
      validTimelineNames(request.retainTimelines))) &&
  (request.acceptOriginalAudio === undefined ||
    typeof request.acceptOriginalAudio === 'boolean');

const MAX_NATIVE_ANGLES = 8;

export const previewNativeSportscodePackage = async (
  source: string,
  timelineName?: string,
  directOpen = false,
) => {
  const snapshot = await inspectNativeSportscodePackage(source, timelineName);
  if (snapshot.streams.length > MAX_NATIVE_ANGLES)
    throw new Error('一度に読み込めるアングルは8つまでです。');
  // Validate the whole layout before selecting a single movie. A saved offset
  // is opaque here: only zero is invariant across time units.
  const unsupported = snapshot.streams.flatMap((stream, index) => {
    const reasons: string[] = [];
    if (stream.declared.length === 0) reasons.push('区間の指定なし');
    if (stream.declared.length > 1)
      reasons.push(`分割映像${stream.declared.length}区間`);
    if (stream.declared.some(({ offset }) => offset !== 0))
      reasons.push('ゼロ以外のオフセット');
    if (stream.files.length > stream.declared.length)
      reasons.push('区間に指定されていない映像あり');
    if (stream.files.length < stream.declared.length)
      reasons.push('指定された映像が不足');
    return reasons.length
      ? [`アングル${index + 1}（${reasons.join('、')}）`]
      : [];
  });
  const fingerprint = fingerprintNativePackage(snapshot);
  if (unsupported.length) {
    const reason = unsupported.join('、') + 'の配置を復元できません。';
    if (directOpen && snapshot.streams.some((s) => s.declared.length > 1)) {
      try {
        const { media, clock } = await previewContentClock(snapshot);
        return {
          snapshot,
          media,
          clock,
          basename: media[0].basename,
          videoPath: media[0].file,
          sourceAudioMuted: media.some((angle) => angle.sourceAudioMuted),
          fingerprint,
        };
      } catch (e) {
        throw new Error(
          reason +
            '撮影日時による配置もできません。' +
            (e instanceof PlacementError
              ? e.message
              : '全映像の日時、順序、長さ、音声設定を確認してください。'),
        );
      }
    }
    throw new Error(
      reason + '全アングルに開始位置0秒が明示された連続映像が1本ずつ必要です。',
    );
  }
  const root = path.dirname(snapshot.timelinePath);
  const media = await Promise.all(
    snapshot.streams.map(async (stream) => {
      const basename = stream.declared[0].basename;
      const file = path.join(root, 'Video', stream.folder, basename);
      if ((await fs.realpath(file)) !== file)
        throw new Error('パッケージ外を参照する映像は読み込めません。');
      return {
        id: `sportscode-${stream.folder}`,
        name: stream.name.trim() || stream.folder,
        clipId: `sportscode-${stream.folder}-source`,
        file,
        basename,
        sourceAudioMuted: stream.sourceAudioMuted,
      };
    }),
  );
  return {
    snapshot,
    media,
    basename: media[0].basename,
    videoPath: media[0].file,
    sourceAudioMuted: media.some((angle) => angle.sourceAudioMuted),
    fingerprint,
    clock: undefined,
  };
};

/** The optional content clock comes exclusively from the direct-open dialog in main. */
export const importNativeSportscodePackage = async (
  request: NativeSportscodeImportRequest,
  workingMediaIsUnchanged?: () => Promise<boolean>,
  confirmedClockKey?: string,
  audioChoice?: 'omit-muted-tracks',
): Promise<PackageDatas> => {
  if (!isNativeSportscodeImportRequest(request))
    throw new Error('Sportscode読み込みの指定が不正です。');
  const { snapshot, basename, media, sourceAudioMuted, fingerprint, clock } =
    await previewNativeSportscodePackage(
      request.source,
      request.timelineName,
      confirmedClockKey !== undefined,
    );
  if (
    request.expectedFingerprint !== fingerprint ||
    clock?.key !== confirmedClockKey
  )
    throw new Error('パッケージが選択後に変更されました。選び直してください。');
  // Only main's direct-open dialog can supply the separate audio choice.
  // The renderer import request can still explicitly keep all original audio.
  const silence = audioChoice === 'omit-muted-tracks';
  if (silence && (!workingMediaIsUnchanged || !sourceAudioMuted || request.acceptOriginalAudio))
    throw new Error('ミュート対象の作業コピー指定を確認できません。');
  if (sourceAudioMuted && !silence && request.acceptOriginalAudio !== true)
    throw new Error(
      '元のミュート設定は引き継げません。音声付きでコピーするか確認してください。',
    );
  const readCollection = () =>
    request.retainTimelines && request.timelineName
      ? readSportscodeTimelineCollection(
          request.source,
          request.timelineName,
          request.retainTimelines,
        )
      : undefined;
  const retained = await readCollection();
  const angles = media.filter((m, i) => i === 0 || media[i - 1].id !== m.id);
  return commitSportscodeCopy({
    directory: request.directory,
    packageName: request.packageName,
    document: snapshot.document,
    collection: retained?.collection,
    sourcePath: snapshot.timelinePath,
    inspectEdits: !!workingMediaIsUnchanged && !clock,
    silentAngleIds: silence
      ? new Set(angles.filter(a => a.sourceAudioMuted).map(a => a.id))
      : undefined,
    media,
    provenance: {
      format: 'native-scvideo',
      timelineName: path.basename(snapshot.timelinePath),
      packageFingerprint: fingerprint,
      videoName: basename,
      angleCount: angles.length,
      ...(clock
        ? {
            alignment: {
              basis: 'confirmed-quicktime-content-date',
              zeroUTC: clock.zeroUTC,
            },
          }
        : {}),
      ...(silence ? { workingAudio: audioChoice } : {}),
      audioSettings: angles.map(({ id, name, sourceAudioMuted }) => ({
        angleId: id,
        name,
        ...(sourceAudioMuted === undefined
          ? {}
          : { isAudioMuted: sourceAudioMuted }),
      })),
      ...(sourceAudioMuted ? { sourceAudioMuted: true } : {}),
    },
    sourceIsUnchanged: async () =>
      (!workingMediaIsUnchanged || (await workingMediaIsUnchanged())) &&
      (!retained || (await readCollection())?.hash === retained.hash) &&
      fingerprintNativePackage(
        await inspectNativeSportscodePackage(
          request.source,
          request.timelineName,
        ),
      ) === fingerprint,
  });
};

interface SportscodeCopyMedia {
  id: string;
  name: string;
  clipId: string;
  file: string;
  placement?: ContentPlacement;
}

interface SportscodeCopyInput {
  document: SportscodeImportRequest['document'];
  directory: string;
  packageName: string;
  sourcePath: string;
  legacyTimelineDurationSeconds?: number;
  media: SportscodeCopyMedia[];
  inspectEdits?: boolean;
  silentAngleIds?: Set<string>;
  provenance: Record<string, unknown>;
  collection?: TimelineCollection;
  sourceIsUnchanged: () => Promise<boolean>;
}

const commitSportscodeCopy = async (
  request: SportscodeCopyInput,
): Promise<PackageDatas> => {
  const sources = await Promise.all(
    request.media.map(async (media) => {
      if (!/\.(mp4|mov|m4v|webm)$/i.test(media.file))
        throw new Error('対応するローカル映像を明示的に選択してください。');
      const stat = await fs.lstat(media.file);
      if (!stat.isFile() || stat.isSymbolicLink())
        throw new Error('映像ファイルを確認できません。');
      return { ...media, stat, realPath: await fs.realpath(media.file) };
    }),
  );
  const directory = await fs.realpath(request.directory);
  if (
    directory
      .split(path.sep)
      .some((part) => /\.(scvideo|scpkg|sczip)$/i.test(part))
  )
    throw new Error('元のパッケージの外に保存先を選択してください。');
  assertOutsideNativePackage(await fs.realpath(request.sourcePath), directory);
  for (const source of sources)
    assertOutsideNativePackage(source.realPath, directory);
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
    sources.reduce((size, source) => size + source.stat.size, 0) +
      Buffer.byteLength(JSON.stringify(request.collection ?? request.document)),
  );
  const staging = await fs.mkdtemp(
    path.join(directory, '.sportaglytics-import-'),
  );
  try {
    const angles: PackageAnglePayload[] = [];
    for (const source of sources) {
      if (angles[angles.length - 1]?.id !== source.id)
        angles.push({
          id: source.id,
          name: source.name,
          role:
            angles.length === 0
              ? 'primary'
              : angles.length === 1
                ? 'secondary'
                : undefined,
          clips: [],
        });
      angles[angles.length - 1].clips.push({
        id: source.clipId,
        sourceKind: 'local',
        source: source.realPath,
        gapBeforeSeconds: 0,
        ...source.placement,
      });
    }
    const embedded = request.inspectEdits && await stageMovieEdits(staging, angles);
    if (request.silentAngleIds)
      await stageMutedAngles(staging, angles, request.silentAngleIds);
    const timed = Boolean(sources[0].placement) || embedded;
    const result = await createPackage(staging, packageName, angles, {
      actionList: request.document.rows.map((row) => row.name),
      sportscodeImport: embedded
        ? { ...request.provenance, alignment: { basis: 'quicktime-empty-edits' } }
        : request.provenance,
      ...(timed
        ? {
            syncData: {
              syncOffset: 0,
              angleOffsets: angles.map(() => 0),
              isAnalyzed: true,
            },
          }
        : {}),
    });
    const documents = request.collection?.timelines.map(
      (entry) => entry.document,
    ) ?? [request.document];
    const lastEventEnd = documents.reduce(
      (latest, document) =>
        document.instances.reduce(
          (end, item) => Math.max(end, item.endTime),
          latest,
        ),
      0,
    );
    if (timed) {
      // Validate the materialized copies too, before exposing the staging folder.
      let end = 0;
      const primaryEnd = result.angles[0]?.clips[0]?.durationSeconds ?? 0;
      if (
        result.angles.length !== angles.length ||
        result.angles.some((angle, i) => {
          const expected = angles[i];
          if (embedded) {
            const last = angle.clips[angle.clips.length - 1];
            const through = (last?.timelineStartSeconds ?? 0) + (last?.durationSeconds ?? 0);
            if (!Number.isFinite(through) || through <= 0 || through < lastEventEnd || through > primaryEnd)
              return true;
          }
          return (
            angle.id !== expected.id ||
            angle.clips.length !== expected.clips.length ||
            angle.clips.some((clip, j) => {
              const plan = expected.clips[j];
              if (
                clip.id !== plan.id ||
                (plan.durationSeconds !== undefined && clip.durationSeconds !== plan.durationSeconds) ||
                clip.timelineStartSeconds !== (plan.timelineStartSeconds ?? 0)
              )
                return true;
              end = Math.max(
                end,
                (clip.timelineStartSeconds ?? 0) + (clip.durationSeconds ?? 0),
              );
              return false;
            })
          );
        }) ||
        lastEventEnd > end
      )
        throw new Error('分割映像の配置または場面の終了時刻を確認できません。');
    } else {
      if (
        result.angles.length !== sources.length ||
        result.angles.some(({ clips }) => {
          const duration = clips[0]?.durationSeconds;
          return (
            clips.length !== 1 ||
            duration === undefined ||
            !Number.isFinite(duration) ||
            duration <= 0 ||
            lastEventEnd > duration
          );
        })
      )
        throw new Error(
          '映像の長さを確認できないか、場面の時刻がいずれかの映像の長さを超えています。',
        );
    }
    const primaryDuration = result.angles[0]?.clips[0]?.durationSeconds;
    if (
      request.legacyTimelineDurationSeconds !== undefined &&
      (primaryDuration === undefined ||
        Math.abs(primaryDuration - request.legacyTimelineDurationSeconds) >
          0.125)
    )
      throw new Error(
        '選択した映像の長さが旧タイムラインの記録と異なります。元映像を選び直してください。',
      );
    await writeTextFileAtomically(
      result.timelinePath,
      JSON.stringify(request.collection ?? request.document),
    );
    const stagedPackage = path.dirname(result.timelinePath);
    const compatibility = await inspectPackageCompatibility(stagedPackage);
    if (compatibility.needsMigration || compatibility.missingMedia.length)
      throw new Error('作成したプロジェクトの検証に失敗しました。');
    const unchanged = await Promise.all(
      sources.map(async (source) => {
        const current = await fs.lstat(source.file);
        return (
          current.isFile() &&
          !current.isSymbolicLink() &&
          current.size === source.stat.size &&
          current.mtimeMs === source.stat.mtimeMs &&
          current.ino === source.stat.ino &&
          current.dev === source.stat.dev &&
          (await fs.realpath(source.file)) === source.realPath
        );
      }),
    );
    if (!unchanged.every(Boolean) || !(await request.sourceIsUnchanged()))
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
