import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isWithinPackageJsonSizeLimit } from '../../../src/shared/packageJsonLimits';
import type {
  ReportPackage,
  ReportAngle,
} from '../../../src/types/ipc/reportPackage';
import { convertSportscodeNativeTimeline } from '../../../src/shared/timeline/sportscodeNativeTimeline';
import {
  inspectNativeSportscodePackage,
  listNativeSportscodePackageTimelines,
  NativeSportscodeMediaMissing,
} from './sportscodeNativeProbe';
import { scopeTimelineIds } from './sportscodeTimelineCollection';
import { previewContentClock } from './sportscodeContentClock';

export type ConfirmReportClock = (
  title: string,
  clock: { zeroUTC: string; intervals: string[] },
) => Promise<boolean>;

export async function readNativeReport(
  root: string,
  member: (relative: string) => Promise<string>,
  text: (relative: string, limit?: number) => Promise<string>,
  confirm?: ConfirmReportClock,
): Promise<ReportPackage> {
  const { names } = await listNativeSportscodePackageTimelines(root);
  if (names.some((name) => /[\\:]/.test(name)))
    throw Error('Invalid timeline name');
  const result: ReportPackage = {
    title: path.basename(root),
    teams: [],
    timelines: [],
    angles: [],
  };
  // Read each document once. Missing media may still leave a valid timeline.
  const first = await text(names[0]);
  const relative = (file: string) => path.relative(root, file);
  let snapshot;
  try {
    snapshot = await inspectNativeSportscodePackage(
      root,
      names[0],
      async (file, limit) =>
        relative(file) === names[0] ? first : text(relative(file), limit),
    );
  } catch (error) {
    if (!(error instanceof NativeSportscodeMediaMissing)) throw error;
  }
  result.timelines.push({
    name: names[0],
    document: snapshot?.document ?? convertSportscodeNativeTimeline(first),
  });
  for (const name of names.slice(1)) {
    result.timelines.push({
      name,
      document: convertSportscodeNativeTimeline(await text(name)),
    });
  }
  if (names.length > 1) scopeTimelineIds(result.timelines);
  // Scoped IDs can grow beyond the byte budget of their source records.
  if (!isWithinPackageJsonSizeLimit(JSON.stringify(result.timelines)))
    throw Error('Report timeline limit');
  // A Report never stages a muted copy or falls back to an external media path.
  if (!snapshot) return result;
  const { streams } = snapshot;
  if (
    streams.length > 8 ||
    streams.some(
      (s) =>
        s.sourceAudioMuted ||
        !s.declared.length ||
        s.declared.length !== s.files.length,
    )
  )
    return result;
  const source = async (file: string) =>
    pathToFileURL(await member(relative(file))).href;
  if (streams.some((s) => s.declared.length > 1)) {
    if (!confirm) return result;
    const preview = await previewContentClock(snapshot).catch(() => null);
    if (!preview || !(await confirm(result.title, preview.clock)))
      return result;
    const byId = new Map<string, ReportAngle>();
    for (const clip of preview.media) {
      const angle: ReportAngle = byId.get(clip.id) ?? {
        name: clip.name,
        offsetSeconds: 0,
        clips: [],
      };
      angle.clips.push({
        id: clip.clipId,
        source: await source(clip.file),
        ...clip.placement,
      });
      byId.set(clip.id, angle);
    }
    result.angles = [...byId.values()];
  } else if (streams.every((s) => s.declared[0].offset === 0)) {
    for (const stream of streams) {
      const file = path.join(
        root,
        'Video',
        stream.folder,
        stream.declared[0].basename,
      );
      result.angles.push({
        name: stream.name.trim() || stream.folder,
        offsetSeconds: 0,
        clips: [
          {
            id: stream.folder,
            source: await source(file),
            timelineStartSeconds: 0,
          },
        ],
      });
    }
  }
  return result;
}
