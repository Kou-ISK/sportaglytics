import { resolveMediaTime } from '../../../src/shared/media/mediaTimeline';
import type { PlaylistMediaReference } from '../../../src/types/playlist/core';
import { parallelSnapshot, canCompare } from './reportParallel';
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
import { readNativePicture } from './sportscodeContentClock';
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
  const pairs = new Map<
    Source,
    { pair: number[]; sequence: boolean; parallel: boolean }
  >();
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
    const sequence = group.asSequence === true;
    const parallel = group.asParallel === true;
    requireValid(
      group.asParallel === undefined ||
        (parallel && !explicit && !sequence && canCompare(source.pkg)),
    );
    requireValid(
      group.asSequence === undefined ||
        (sequence && !explicit && source.pkg.sequence),
    );
    const indices: unknown = explicit
      ? group.angleIndices
      : source.pkg.angles.map((_, i) => i);
    requireValid(
      size <= 8 &&
        (!explicit || size >= 2) &&
        Array.isArray(indices) &&
        indices.length >= 1 &&
        (sequence || parallel || indices.length <= 2),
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
        prior.sequence === sequence &&
          prior.parallel === parallel &&
          prior.pair.length === pair.length &&
          prior.pair.every((v, i) => pair[i] === v),
      );
    pairs.set(source, { pair, sequence, parallel });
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
    return { source, t, selected, timeline, pair, sequence, parallel };
  });
}

type Movie = {
  file: string;
  origin: number;
  through: number;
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
  return (start) => {
    const media = resolveMediaTime(angle, start);
    requireValid(media && media.globalEnd > start);
    const { file } = localMember(root, media.clip.source);
    requireValid(!/\.stpkg[/\\]/i.test(file));
    return {
      file,
      origin: media.clip.timelineStartSeconds,
      through: media.globalEnd,
    };
  };
}

async function movie(
  root: string,
  angle: ReportAngle,
  sequence: boolean,
  packageId?: string,
): Promise<SceneMovie> {
  if (!packageId) {
    const resolve = nativeMovie(root, angle);
    if (sequence && angle.clips[0].durationSeconds === undefined) {
      const single = resolve(0, 0);
      const through = (await readNativePicture(single.file)).durationSeconds;
      requireValid(Number.isFinite(through) && through > 0 && through <= 86400);
      return () => ({ ...single, through });
    }
    return resolve;
  }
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
  // Existing package references retain the whole timeline, including
  // declared black/silent intervals. Expansion is stricter: every selected
  // camera needs uninterrupted coverage of the entire requested interval.
  const runs: ReportAngle['clips'] = [];
  let previousEnd = 0;
  for (const clip of sequence ? resolved.clips : []) {
    const start = clip.timelineStartSeconds;
    const duration = clip.durationSeconds;
    requireValid(start >= previousEnd && duration !== undefined);
    const previous = runs[runs.length - 1];
    const adjacent = previous && start === previousEnd;
    previousEnd = start + duration;
    if (adjacent)
      previous.durationSeconds = previousEnd - previous.timelineStartSeconds;
    else runs.push({ ...clip });
  }
  const bounds = { clips: runs, offsetSeconds: resolved.offsetSeconds };
  return (start, end) => {
    const media = sequence
      ? resolveMediaTime(bounds, start)
      : { globalEnd: Infinity };
    requireValid(media && media.globalEnd >= end);
    return {
      file,
      origin: 0,
      through: media.globalEnd,
      reference: {
        packagePath: root,
        packageId,
        mediaPath: relative.split(path.sep).join('/'),
      },
    };
  };
}

export async function playable(
  { root, pkg, verify }: Source,
  pair: number[],
  sequence: boolean,
  parallel: boolean,
) {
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
  if (sequence || parallel) {
    requireValid(pkg.sequence === (id ? 'synchronized' : 'native'));
    const paths = new Set<string>();
    for (const angle of pkg.angles)
      for (const clip of angle.clips) {
        requireValid(!paths.has(clip.source));
        paths.add(clip.source);
      }
  }
  const movies = await Promise.all(
    pair.map((index) =>
      movie(root, pkg.angles[index], sequence || parallel, id),
    ),
  );
  return {
    id,
    parallelViews: parallel ? parallelSnapshot(root, pkg, id) : undefined,
    *parts(start: number, end: number) {
      if (sequence) {
        for (const [angle, resolve] of movies.entries()) {
          let from = start;
          let part = 0;
          while (from < end) {
            const primary = resolve(from, end);
            const to = Math.min(primary.through, end);
            requireValid(to > from && Number.isFinite(primary.through));
            yield {
              primary,
              secondary: undefined,
              from,
              to,
              view: { angle, part: part++, from, to },
            };
            from = to;
          }
        }
        return;
      }
      const main = movies[0](start, end);
      const second = movies[1]?.(start, end);
      if (parallel) {
        for (const resolve of movies.slice(2)) {
          const other = resolve(start, end);
          requireValid(other.origin === main.origin && end <= other.through);
        }
      }
      requireValid(end <= main.through && (!second || end <= second.through));
      requireValid(
        !second ||
          (main.origin === second.origin &&
            ((id && pkg.angles.length <= 2) || main.file !== second.file)),
      );
      yield {
        primary: main,
        secondary: second,
        from: start,
        to: end,
        view: undefined,
      };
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
  for (const { source, pair, sequence, parallel } of groups)
    if (!media.has(source)) {
      const data = await playable(source, pair, sequence, parallel);
      const id = data.id;
      if (id) {
        requireValid(!identities.has(id));
        identities.add(id);
      }
      media.set(source, data);
    }
  let budget = MAX_PACKAGE_JSON_BYTES;
  let shifted = 0;
  let expandedScenes = 0;
  let remaining = MAX_ANALYSIS_REVIEW_IDS;
  let singleAngleScenes = 0;
  const items = groups.flatMap(
    ({ source, t, selected, timeline, pair: indices, sequence }) => {
      if (sequence) expandedScenes += selected.length;
      if (source.pkg.angles.length > 1 && indices.length === 1)
        singleAngleScenes += selected.length;
      const pair = media.get(source);
      requireValid(pair);
      return buildPlaylistItemsFromTimeline(selected, {
        sourceTimeline: timeline,
        createId: () => randomUUID(),
      }).flatMap((item) => {
        const entries = [];
        for (const { primary, secondary, from, to, view } of pair.parts(
          item.startTime,
          item.endTime,
        )) {
          requireValid(--remaining >= 0);
          const { origin } = primary;
          if (origin) shifted++;
          const result = {
            ...item,
            ...(view && { id: randomUUID() }),
            ...(pair.parallelViews && { parallelViews: pair.parallelViews }),
            videoSource: primary.file,
            videoSource2: secondary?.file,
            startTime: from - origin,
            endTime: to - origin,
            mediaReference: primary.reference,
            mediaReference2: secondary?.reference,
            timelineItemId: JSON.stringify([
              'report',
              source.pkg.timelines.indexOf(t),
              t.name,
              // Preserve the original times for translated entries without
              // changing legacy IDs or giving saved metadata playback authority.
              ...(origin || view
                ? [
                    {
                      origin,
                      start: item.startTime,
                      end: item.endTime,
                      ...view,
                    },
                  ]
                : []),
              item.timelineItemId,
            ]),
          };
          budget -= Buffer.byteLength(JSON.stringify(result)) + 1;
          requireValid(
            budget >= 0 &&
              isPlaylistItem(result) &&
              result.sourceInstanceNumber,
          );
          entries.push(result);
        }
        return entries;
      });
    },
  );
  return {
    items,
    shifted,
    expandedScenes,
    singleAngleScenes,
    verify: async () => {
      for (const pair of media.values()) await pair.verify();
    },
  };
}
