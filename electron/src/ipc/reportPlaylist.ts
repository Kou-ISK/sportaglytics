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
    const indices: unknown =
      size > 2 ? group.angleIndices : source.pkg.angles.map((_, i) => i);
    requireValid(
      size <= 8 &&
        (size > 2 || group.angleIndices === undefined) &&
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

async function movie(root: string, angle: ReportAngle, packageId?: string) {
  const file = fileURLToPath(angle.clips[0].source);
  const relative = path.relative(root, file);
  requireValid(
    relative && !relative.startsWith('..') && !path.isAbsolute(relative),
  );
  if (!packageId) {
    // Native split clocks require an explicit placement which a flat
    // Playlist media source cannot encode. Never substitute clip one.
    requireValid(
      !/\.stpkg[/\\]/i.test(file) &&
        angle.clips.length === 1 &&
        angle.offsetSeconds === 0 &&
        angle.clips[0].timelineStartSeconds === 0,
    );
    return { file };
  }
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
  return {
    file,
    reference: {
      packagePath: root,
      packageId,
      mediaPath: relative.split(path.sep).join('/'),
    },
  };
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
  if (pkg.angles.length > 2)
    requireValid(!secondary || primary.file !== secondary.file);
  return {
    primary,
    secondary,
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
      const id = data.primary.reference?.packageId;
      if (id) {
        requireValid(!identities.has(id));
        identities.add(id);
      }
      media.set(source, data);
    }
  let budget = MAX_PACKAGE_JSON_BYTES;
  const items = groups.flatMap(({ source, t, selected, timeline }) => {
    const pair = media.get(source);
    requireValid(pair);
    const { primary, secondary } = pair;
    return buildPlaylistItemsFromTimeline(selected, {
      sourceTimeline: timeline,
      createId: () => randomUUID(),
      videoSources: { primary: primary.file, secondary: secondary?.file },
    }).map((item) => {
      const result = {
        ...item,
        mediaReference: primary.reference,
        mediaReference2: secondary?.reference,
        timelineItemId: JSON.stringify([
          'report',
          source.pkg.timelines.indexOf(t),
          t.name,
          item.timelineItemId,
        ]),
      };
      budget -= Buffer.byteLength(JSON.stringify(result)) + 1;
      requireValid(
        budget >= 0 && isPlaylistItem(result) && result.sourceInstanceNumber,
      );
      return result;
    });
  });
  return {
    items,
    verify: async () => {
      for (const pair of media.values()) await pair.verify();
    },
  };
}
