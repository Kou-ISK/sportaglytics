import { angleOrder } from '../../../../../../shared/media/angleOrder';
import { resolvePackageMediaPath } from '../../../../../../shared/media/packageMediaPath';
import type {
  MetaData,
  PackageMediaClip,
  VideoAngleConfig,
} from '../../../../../../types/package/metadata';

type LoadedAngle = {
  playbackFormat?: 'fragmented-mp4';
  id: string;
  name: string;
  relativePath?: string;
  absolutePath: string;
  sourceKind: 'local' | 'youtube';
  playbackOffsetSeconds: number;
  role?: 'primary' | 'secondary';
  clips: PackageMediaClip[];
};

const normalizeAngleName = (value: unknown, index: number) => {
  if (typeof value === 'string' && value.trim()) return value.trim();
  return `Angle ${index + 1}`;
};

const asConfigObject = (
  config: unknown,
): Partial<MetaData> & Record<string, unknown> => {
  if (config && typeof config === 'object') {
    return config as Partial<MetaData> & Record<string, unknown>;
  }
  return {};
};

const normalizeRelativePath = (angle: unknown): string | undefined => {
  if (
    angle &&
    typeof angle === 'object' &&
    'relativePath' in angle &&
    typeof (angle as { relativePath?: unknown }).relativePath === 'string'
  ) {
    return (angle as { relativePath: string }).relativePath;
  }

  if (
    angle &&
    typeof angle === 'object' &&
    'path' in angle &&
    typeof (angle as { path?: unknown }).path === 'string'
  ) {
    return (angle as { path: string }).path;
  }

  return undefined;
};

const normalizeSourceUrl = (angle: unknown): string | undefined => {
  if (
    angle &&
    typeof angle === 'object' &&
    'sourceUrl' in angle &&
    typeof (angle as { sourceUrl?: unknown }).sourceUrl === 'string'
  ) {
    const value = (angle as { sourceUrl: string }).sourceUrl.trim();
    return /^https:\/\/(?:www\.)?(?:youtube\.com|youtu\.be)\//i.test(value)
      ? value
      : undefined;
  }
  return undefined;
};

const normalizeYoutubePlaybackOffset = (angle: unknown): number => {
  if (!angle || typeof angle !== 'object' || !('clips' in angle)) return 0;
  const clips = (angle as { clips?: unknown }).clips;
  if (!Array.isArray(clips) || clips.length === 0) return 0;
  const firstClip = clips[0];
  if (
    !firstClip ||
    typeof firstClip !== 'object' ||
    !('gapBeforeSeconds' in firstClip)
  ) {
    return 0;
  }
  const value = firstClip as {
    timelineStartSeconds?: unknown;
    gapBeforeSeconds?: unknown;
  };
  const start =
    typeof value.timelineStartSeconds === 'number'
      ? value.timelineStartSeconds
      : value.gapBeforeSeconds;
  return typeof start === 'number' && Number.isFinite(start)
    ? -Math.max(0, start)
    : 0;
};

const normalizeClips = (
  angle: unknown,
  packagePath: string,
): PackageMediaClip[] => {
  if (!angle || typeof angle !== 'object' || !('clips' in angle)) return [];
  const clips = (angle as { clips?: unknown }).clips;
  if (!Array.isArray(clips)) return [];
  let legacyCursor = 0;
  return clips.flatMap((clip, index) => {
    if (!clip || typeof clip !== 'object') return [];
    const value = clip as Record<string, unknown>;
    const sourceKind = value.sourceKind === 'youtube' ? 'youtube' : 'local';
    const relativePath =
      typeof value.relativePath === 'string' ? value.relativePath : undefined;
    const sourceUrl =
      typeof value.sourceUrl === 'string' ? value.sourceUrl : undefined;
    const source =
      sourceKind === 'youtube'
        ? sourceUrl
        : relativePath
          ? resolvePackageMediaPath(packagePath, relativePath)
          : undefined;
    if (!source) return [];
    const gapBeforeSeconds =
      typeof value.gapBeforeSeconds === 'number' &&
      Number.isFinite(value.gapBeforeSeconds)
        ? Math.max(0, value.gapBeforeSeconds)
        : 0;
    const durationSeconds =
      typeof value.durationSeconds === 'number' &&
      Number.isFinite(value.durationSeconds) &&
      value.durationSeconds > 0
        ? value.durationSeconds
        : undefined;
    const timelineStartSeconds =
      typeof value.timelineStartSeconds === 'number' &&
      Number.isFinite(value.timelineStartSeconds)
        ? Math.max(0, value.timelineStartSeconds)
        : legacyCursor + gapBeforeSeconds;
    legacyCursor = timelineStartSeconds + (durationSeconds ?? 0);
    return [
      {
        id: typeof value.id === 'string' ? value.id : `clip-${index + 1}`,
        sourceKind,
        source,
        gapBeforeSeconds,
        timelineStartSeconds,
        durationSeconds,
      },
    ];
  });
};

const resolveAnglesFromConfig = (
  config: unknown,
  packagePath: string,
): {
  angles: LoadedAngle[];
} => {
  const configObj = asConfigObject(config);
  const anglesRaw = Array.isArray(configObj.angles) ? configObj.angles : [];

  const normalizedAngles: LoadedAngle[] = anglesRaw
    .map((angle, index) => {
      const relativePath = normalizeRelativePath(angle);
      const sourceUrl = normalizeSourceUrl(angle);
      if (!relativePath && !sourceUrl) return null;
      return {
        id: String(
          (angle as VideoAngleConfig)?.id ||
            (angle as { id?: unknown }).id ||
            (angle as { name?: unknown }).name ||
            `angle-${index + 1}`,
        ),
        name: normalizeAngleName(
          (angle as VideoAngleConfig)?.name ||
            (angle as { name?: unknown }).name,
          index,
        ),
        playbackFormat:
          angle.playbackFormat === 'fragmented-mp4'
            ? 'fragmented-mp4'
            : undefined,
        relativePath,
        absolutePath:
          sourceUrl || resolvePackageMediaPath(packagePath, relativePath ?? ''),
        sourceKind: sourceUrl ? 'youtube' : 'local',
        playbackOffsetSeconds: sourceUrl
          ? normalizeYoutubePlaybackOffset(angle)
          : 0,
        role:
          (angle as VideoAngleConfig)?.role === 'primary' ||
          (angle as VideoAngleConfig)?.role === 'secondary'
            ? (angle as VideoAngleConfig).role
            : undefined,
        clips: normalizeClips(angle, packagePath),
      };
    })
    .filter(Boolean) as LoadedAngle[];

  return { angles: normalizedAngles };
};

export const buildVideoListFromConfig = (
  config: unknown,
  packagePath: string,
): {
  videoList: string[];
  angles: LoadedAngle[];
} => {
  const configObj = asConfigObject(config);
  const { angles } = resolveAnglesFromConfig(config, packagePath);

  const tightRelative =
    typeof configObj.tightViewPath === 'string' ? configObj.tightViewPath : '';
  const wideRelative =
    typeof configObj.wideViewPath === 'string' ? configObj.wideViewPath : '';

  const fallbackAngles: LoadedAngle[] =
    angles.length === 0 && tightRelative
      ? [
          {
            id: 'tight',
            name: 'Angle 1',
            relativePath: tightRelative,
            absolutePath: resolvePackageMediaPath(packagePath, tightRelative),
            sourceKind: 'local' as const,
            playbackOffsetSeconds: 0,
            clips: [],
          },
          ...(wideRelative
            ? [
                {
                  id: 'wide',
                  name: 'Angle 2',
                  relativePath: wideRelative,
                  absolutePath: resolvePackageMediaPath(
                    packagePath,
                    wideRelative,
                  ),
                  sourceKind: 'local' as const,
                  playbackOffsetSeconds: 0,
                  clips: [],
                },
              ]
            : []),
        ]
      : [];

  const activeAngles = angles.length
    ? angleOrder(angles, configObj.primaryAngleId, configObj.secondaryAngleId)
    : fallbackAngles;
  const videoList = activeAngles.map((angle) => angle.absolutePath);

  return { videoList, angles: activeAngles };
};
