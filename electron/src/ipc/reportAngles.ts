import { pathToFileURL } from 'node:url';
import { angleOrder } from '../../../src/shared/media/angleOrder';
import { getAngleOffset } from '../../../src/shared/media/mediaTimeline';
import {
  MAX_PACKAGE_TIMELINE_CLIPS,
  MAX_PACKAGE_TIMELINE_SECONDS,
} from '../../../src/shared/media/packageMediaLimits';
import type { ReportAngle } from '../../../src/types/ipc/reportPackage';
import { isPlainObject, normalizeSyncDataPayload } from './ipcPayloadGuards';

const valid = (x: unknown): x is number =>
  typeof x === 'number' &&
  Number.isFinite(x) &&
  x >= 0 &&
  x <= MAX_PACKAGE_TIMELINE_SECONDS;

// Resolve all media inside the selected package before exposing a playable
// angle. Never shrink the set before resolving offsets, even for offline clips.
export async function readReportAngles(
  config: Record<string, unknown>,
  member: (relative: string) => Promise<string>,
): Promise<ReportAngle[]> {
  const raw = config.angles;
  if (!Array.isArray(raw) || raw.length > 8 || !raw.length) return [];
  const angles = [];
  const ids = new Set<string>();
  let remaining = MAX_PACKAGE_TIMELINE_CLIPS;
  for (const entry of raw) {
    if (!isPlainObject(entry)) return [];
    const id = entry.id ?? (raw.length === 1 ? 'primary' : undefined);
    if (typeof id !== 'string' || !id.trim() || ids.has(id)) return [];
    ids.add(id);
    angles.push({ id, role: entry.role, entry });
  }
  if (
    [config.primaryAngleId, config.secondaryAngleId].some(
      (id) => id != null && (typeof id !== 'string' || !ids.has(id)),
    )
  )
    return [];
  if (
    config.primaryAngleId != null &&
    config.primaryAngleId === config.secondaryAngleId
  )
    return [];
  for (const [role, id] of [
    ['primary', config.primaryAngleId],
    ['secondary', config.secondaryAngleId],
  ]) {
    if (id == null && angles.filter((a) => a.role === role).length > 1)
      return [];
  }
  const sync = normalizeSyncDataPayload(config.syncData);
  if (config.syncData != null && !sync) return [];
  if (sync && Math.abs(sync.syncOffset) > MAX_PACKAGE_TIMELINE_SECONDS)
    return [];
  const result: ReportAngle[] = [];
  for (const [index, { entry }] of angleOrder(
    angles,
    config.primaryAngleId,
    config.secondaryAngleId,
  ).entries()) {
    if (
      entry.sourceKind !== 'local' ||
      entry.sourceUrl ||
      typeof entry.relativePath !== 'string' ||
      !Array.isArray(entry.clips) ||
      !entry.clips.length
    )
      continue;
    remaining -= entry.clips.length;
    if (remaining < 0) return [];
    const clips: ReportAngle['clips'] = [];
    const seen = new Set<string>();
    const gaps = new Map<string, number>();
    for (const rawClip of entry.clips) {
      if (
        !isPlainObject(rawClip) ||
        rawClip.sourceKind !== 'local' ||
        rawClip.sourceUrl ||
        typeof rawClip.relativePath !== 'string' ||
        !/^videos[\\/].+\.(mp4|m4v|mov|webm)$/i.test(rawClip.relativePath)
      )
        break;
      const {
        timelineStartSeconds: start,
        durationSeconds: duration,
        gapBeforeSeconds: gap,
      } = rawClip;
      const id = rawClip.id ?? (entry.clips.length === 1 ? 'only' : undefined);
      if (
        typeof id !== 'string' ||
        !id.trim() ||
        seen.has(id) ||
        !valid(start) ||
        (gap !== undefined && !valid(gap))
      )
        break;
      if (duration === undefined) {
        if (entry.clips.length !== 1 || start !== 0 || gap !== 0) break;
      } else if (
        !valid(duration) ||
        duration <= 0 ||
        start + duration > MAX_PACKAGE_TIMELINE_SECONDS
      )
        break;
      seen.add(id);
      if (gap !== undefined) gaps.set(id, gap);
      let source: string;
      try {
        source = pathToFileURL(await member(rawClip.relativePath)).href;
      } catch (error) {
        if (
          error instanceof Error &&
          'code' in error &&
          error.code === 'ENOENT'
        )
          break;
        throw error;
      }
      clips.push({
        id,
        source,
        timelineStartSeconds: start,
        durationSeconds: duration,
      });
    }
    if (
      clips.length !== entry.clips.length ||
      !entry.clips.some((c) => c.relativePath === entry.relativePath)
    )
      continue;
    clips.sort((a, b) => a.timelineStartSeconds - b.timelineStartSeconds);
    if (
      clips.some((clip, i) => {
        const expected =
          clip.timelineStartSeconds -
          (i
            ? clips[i - 1].timelineStartSeconds +
              (clips[i - 1].durationSeconds ?? 0)
            : 0);
        return (
          expected < -1e-8 ||
          Math.abs((gaps.get(clip.id) ?? expected) - expected) > 1e-6
        );
      })
    )
      continue;
    const offsetSeconds = getAngleOffset(sync ?? undefined, index);
    result.push({
      name:
        typeof entry.name === 'string' && entry.name.trim()
          ? entry.name
          : 'アングル ' + (index + 1),
      clips,
      offsetSeconds,
    });
  }
  return result;
}
