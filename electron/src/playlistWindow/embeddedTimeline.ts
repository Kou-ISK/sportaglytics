import * as path from 'node:path';
import { realpath } from 'node:fs/promises';
import { findMediaPackageRoot } from '../mediaReferences/packageIdentity';
import { readMediaTimeline } from '../ipc/mediaTimelineSource';
import {
  buildExportTimelineSegments,
  type ExportTimelineSegment,
  type ExportTimeRange,
} from '../ipc/exportTimelineRange';
import { createEmbeddedSourceGuard } from './acceptedEmbeddedAssets';
import {
  usesVirtualClipTimeline,
  MAX_PACKAGE_TIMELINE_SECONDS,
} from '../../../src/types/package/clipTimeline';
import type { MediaTimeline } from '../../../src/shared/media/mediaTimeline';

export interface EmbeddedRange {
  anchor: string;
  segments: ExportTimelineSegment[];
}

// Keep the same placement and offset rules as playback. A saved reference
// points at a member of an angle, not necessarily the part containing the play.
export function createEmbeddedTimelines(): {
  resolve: (source: string, range: ExportTimeRange) => Promise<EmbeddedRange>;
  assertCurrent: () => void;
} {
  const guard = createEmbeddedSourceGuard();
  const plans = new Map<string, MediaTimeline | null>();
  const resolve = async (
    source: string,
    range: ExportTimeRange,
  ): Promise<EmbeddedRange> => {
    const direct = {
      anchor: source,
      segments: [
        {
          sourcePath: source,
          sourceStart: range.start,
          duration: range.end - range.start,
        },
      ],
    };
    const root = findMediaPackageRoot(source);
    if (!root) return direct;
    if (!plans.has(source)) {
      const canonical = await realpath(root);
      const track = async (file: string): Promise<void> => {
        const relative = path.relative(canonical, await realpath(file));
        if (
          !relative ||
          relative === '..' ||
          relative.startsWith('..' + path.sep) ||
          path.isAbsolute(relative)
        )
          throw Error('INVALID_PACKAGE_MEDIA_PATH');
        guard.track(file);
      };
      await track(path.join(root, '.metadata', 'config.json'));
      const timeline = await readMediaTimeline(source);
      if (
        timeline &&
        (usesVirtualClipTimeline(timeline.clips) ||
          timeline.offsetSeconds !== 0)
      ) {
        for (const clip of timeline.clips) await track(clip.source);
        plans.set(
          source,
          timeline.clips.some((c) => c.durationSeconds === undefined)
            ? await readMediaTimeline(source, true)
            : timeline,
        );
      } else plans.set(source, null);
    }
    const plan = plans.get(source);
    if (!plan) return direct;
    if (range.end > MAX_PACKAGE_TIMELINE_SECONDS)
      throw Error('PLAYLIST_INVALID_EMBEDDED_RANGE');
    const segments = buildExportTimelineSegments(
      plan.clips.map((clip) => {
        if (!clip.durationSeconds) throw Error('INVALID_MEDIA_TIMELINE');
        return {
          id: clip.id,
          sourcePath: clip.source,
          timelineStartSeconds: clip.timelineStartSeconds,
          durationSeconds: clip.durationSeconds,
        };
      }),
      plan.offsetSeconds,
      range,
    );
    return { anchor: plan.clips[0].source, segments };
  };
  return { resolve, assertCurrent: guard.assertCurrent };
}
