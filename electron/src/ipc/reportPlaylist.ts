import { resolveMediaTime } from '../../../src/shared/media/mediaTimeline';
import type { PlaylistMediaReference } from '../../../src/types/playlist/core';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../src/types/ipc/analysisWindow';
import { isPlaylistItem } from '../../../src/types/ipc/playlistWindow';
import type {
  ReportPackage,
  ReportAngle,
} from '../../../src/types/ipc/reportPackage';
import { MAX_PACKAGE_JSON_BYTES } from '../../../src/shared/packageJsonLimits';
import { buildPlaylistItemsFromTimeline } from '../../../src/shared/playlist/buildPlaylistItemsFromTimeline';
import { normalizeTimelineData } from '../../../src/utils/scTimelineConverter';
import { readMediaTimeline } from './mediaTimelineSource';
import { reportMembers } from './reportMembers';
import { readBoundedSportscodeMetadata } from './readBoundedSportscodeMetadata';
import { isPlainObject } from './ipcPayloadGuards';

type Source = { pkg: ReportPackage; root: string; verify: () => Promise<void> };
export type ReportSelection = Map<string, Source>;
function requireValid(value: unknown): asserts value {
  if (!value) throw Error('Unavailable Report selection');
}

// Resolve only the Main-owned snapshot. The renderer may choose scene IDs,
// never a movie, source offset, instance contents, or a destination path.
export function selectReportScenes(sources: ReportSelection, request: unknown) {
  requireValid(
    Array.isArray(request) &&
      request.length &&
      request.length <= MAX_ANALYSIS_REVIEW_IDS,
  );
  const seen = new Set<ReportPackage['timelines'][number]>();
  const pairs = new Map<Source, number[]>();
  let count = 0;
  return request.map((group) => {
    requireValid(
      isPlainObject(group) &&
        typeof group.selectionKey === 'string' &&
        Number.isSafeInteger(group.timeline) &&
        typeof group.timeline === 'number' &&
        Array.isArray(group.ids),
    );
    const source = sources.get(group.selectionKey);
    const t = source?.pkg.timelines[group.timeline];
    requireValid(source && t && !seen.has(t));
    seen.add(t);
    const size = source.pkg.angles.length;
    // Never silently drop a camera or borrow a path from another selection.
    const explicit = group.angleIndices !== undefined;
    const indices: unknown = explicit
      ? group.angleIndices
      : source.pkg.angles.map((_, i) => i);
    requireValid(
      size <= 8 &&
        (!explicit || size >= 2) &&
        Array.isArray(indices) &&
        indices.length >= 1 &&
        indices.length <= 2,
    );
    const pair: number[] = [];
    for (const index of indices) {
      requireValid(
        Number.isSafeInteger(index) &&
          index >= 0 &&
          index < size &&
          !pair.includes(index),
      );
      pair.push(index);
    }
    const prior = pairs.get(source);
    if (prior)
      requireValid(
        prior.length === pair.length && prior.every((v, i) => pair[i] === v),
      );
    pairs.set(source, pair);
    count += group.ids.length;
    const ids = new Set(group.ids);
    requireValid(
      count <= MAX_ANALYSIS_REVIEW_IDS &&
        ids.size > 0 &&
        ids.size === group.ids.length,
    );
    const rows = t.document.instances;
    const unique = new Set<string>();
    for (const r of rows) {
      requireValid(
        typeof r.id === 'string' &&
          r.id.trim() &&
          !unique.has(r.id) &&
          Number.isFinite(r.startTime) &&
          Number.isFinite(r.endTime) &&
          r.startTime >= 0 &&
          r.endTime >= r.startTime,
      );
      unique.add(r.id);
    }
    const timeline = rows.map((r) => normalizeTimelineData(r, 'preserve'));
    const selected = timeline
      .filter((r) => ids.has(r.id))
      .sort((a, b) => a.startTime - b.startTime);
    requireValid(
      selected.length === ids.size &&
        selected.every((r) => r.endTime > r.startTime),
    );
    return { source, t, selected, timeline, pair };
  });
}

type Movie = {
  file: string;
  origin: number;
  reference?: PlaylistMediaReference;
};
type SceneMovie = (start: number, end: number) => Movie;

function localMember(root: string, source: string) {
  const file = fileURLToPath(source);
  const relative = path.relative(root, file);
  requireValid(
    relative && !relative.startsWith('..') && !path.isAbsolute(relative),
  );
  return { file, relative };
}

// A flat Playlist item has one shared clock. Only use Main's confirmed
// placements, and only when the whole interval fits one clip per camera.
function nativeMovie(root: string, angle: ReportAngle): SceneMovie {
  requireValid(/\.scvideo$/i.test(root) && angle.offsetSeconds === 0);
  let through = 0;
  for (const clip of angle.clips) {
    const start = clip.timelineStartSeconds;
    requireValid(Number.isFinite(start) && start >= through);
    const length = clip.durationSeconds;
    if (length === undefined) {
      requireValid(angle.clips.length === 1 && start === 0);
    } else {
      requireValid(Number.isFinite(length) && length > 0);
      through = start + length;
      requireValid(through <= 86400);
    }
  }
  return (start, end) => {
    const media = resolveMediaTime(angle, start);
    requireValid(media && end <= media.globalEnd);
    const { file } = localMember(root, media.clip.source);
    requireValid(!/\.stpkg[/\\]/i.test(file));
    return { file, origin: media.clip.timelineStartSeconds };
  };
}

async function movie(
  root: string,
  angle: ReportAngle,
  packageId?: string,
): Promise<SceneMovie> {
  if (!packageId) return nativeMovie(root, angle);
  const { file, relative } = localMember(root, angle.clips[0].source);
  const resolved = await readMediaTimeline(file);
  requireValid(
    resolved &&
      resolved.offsetSeconds === angle.offsetSeconds &&
      resolved.clips.length === angle.clips.length &&
      resolved.clips.every((clip, i) => {
        const expected = angle.clips[i];
        return (
          clip.source === fileURLToPath(expected.source) &&
          clip.timelineStartSeconds === expected.timelineStartSeconds &&
          clip.durationSeconds === expected.durationSeconds
        );
      }),
  );
  return () => ({
    file,
    origin: 0,
    reference: {
      packagePath: root,
      packageId,
      mediaPath: relative.split(path.sep).join('/'),
    },
  });
}

async function playable({ root, pkg, verify }: Source, pair: number[]) {
  await verify();
  const identity = reportMembers(root);
  let id: string | undefined;
  if (/\.stpkg$/i.test(root)) {
    // Normal Playlist registration can create an identity on first use.
    // Read-only Report sources must have one already.
    const raw = await readBoundedSportscodeMetadata(
      await identity.member('.metadata/package-id.json'),
      4096,
    );
    const data: unknown = JSON.parse(raw.toString('utf8'));
    requireValid(
      isPlainObject(data) &&
        typeof data.id === 'string' &&
        /^[a-f\d-]{36}$/i.test(data.id),
    );
    id = data.id;
  }
  const [primary, secondary] = await Promise.all(
    pair.map((index) => movie(root, pkg.angles[index], id)),
  );
  return {
    id,
    at(start: number, end: number) {
      const main = primary(start, end);
      const second = secondary?.(start, end);
      requireValid(
        !second ||
          (main.origin === second.origin &&
            ((id && pkg.angles.length <= 2) || main.file !== second.file)),
      );
      return { primary: main, secondary: second };
    },
    verify: async () => {
      await verify();
      await identity.verify();
    },
  };
}

export async function prepareReportPlaylist(
  groups: ReturnType<typeof selectReportScenes>,
) {
  const media = new Map<Source, Awaited<ReturnType<typeof playable>>>();
  const identities = new Set<string>();
  for (const { source, pair } of groups)
    if (!media.has(source)) {
      const data = await playable(source, pair);
      const id = data.id;
      if (id) {
        requireValid(!identities.has(id));
        identities.add(id);
      }
      media.set(source, data);
    }
  let budget = MAX_PACKAGE_JSON_BYTES;
  let shifted = 0;
  let singleAngleScenes = 0;
  const items = groups.flatMap(
    ({ source, t, selected, timeline, pair: indices }) => {
      if (source.pkg.angles.length > 1 && indices.length === 1)
        singleAngleScenes += selected.length;
      const pair = media.get(source);
      requireValid(pair);
      return buildPlaylistItemsFromTimeline(selected, {
        sourceTimeline: timeline,
        createId: () => randomUUID(),
      }).map((item) => {
        const { primary, secondary } = pair.at(item.startTime, item.endTime);
        const { origin } = primary;
        if (origin) shifted++;
        const result = {
          ...item,
          videoSource: primary.file,
          videoSource2: secondary?.file,
          startTime: item.startTime - origin,
          endTime: item.endTime - origin,
          mediaReference: primary.reference,
          mediaReference2: secondary?.reference,
          timelineItemId: JSON.stringify([
            'report',
            source.pkg.timelines.indexOf(t),
            t.name,
            // Preserve the original times for translated entries without
            // changing legacy IDs or giving saved metadata playback authority.
            ...(origin
              ? [{ origin, start: item.startTime, end: item.endTime }]
              : []),
            item.timelineItemId,
          ]),
        };
        budget -= Buffer.byteLength(JSON.stringify(result)) + 1;
        requireValid(
          budget >= 0 && isPlaylistItem(result) && result.sourceInstanceNumber,
        );
        return result;
      });
    },
  );
  return {
    items,
    shifted,
    singleAngleScenes,
    verify: async () => {
      for (const pair of media.values()) await pair.verify();
    },
  };
}
