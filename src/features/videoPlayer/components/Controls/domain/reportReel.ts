import { MAX_ANALYSIS_REVIEW_IDS } from '../../../../../types/ipc/analysisWindow';
import type { TimelineData } from '../../../../../types/timeline/core';
import { scopedScenes, type ChartSource } from './aggregateChart';

export type PlaySelection = (groups: TimelineData[][]) => void;
export type ReelPart = { source: ChartSource; scenes: TimelineData[] };

// A batch has one slot per selected timeline, even for a zero count.
// Resolve the original items in that source only. Never play a partial sum.
export function reportReel(
  options: readonly ChartSource[],
  groups: readonly TimelineData[][],
): ReelPart[] | undefined {
  if (!options.length || groups.length !== options.length) return;
  const parts: ReelPart[] = [];
  let size = 0;
  for (const [index, group] of groups.entries()) {
    if (!group.length) continue;
    const source = options[index];
    size += group.length;
    if (!source.pkg.angles.length || size > MAX_ANALYSIS_REVIEW_IDS) return;
    const originals = scopedScenes(source);
    if (!originals) return;
    const byId = new Map(originals.map((item) => [item.id, item]));
    const scenes: TimelineData[] = [];
    for (const { id, startTime, endTime, actionName } of group) {
      const scene = byId.get(id);
      if (
        !scene ||
        scene.actionName !== actionName ||
        scene.startTime !== startTime ||
        scene.endTime !== endTime ||
        startTime >= endTime
      )
        return;
      scenes.push(scene);
      byId.delete(id);
    }
    parts.push({
      source,
      scenes: scenes.sort((x, y) => x.startTime - y.startTime),
    });
  }
  return parts.length ? parts : undefined;
}
