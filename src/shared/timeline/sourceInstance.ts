import type { TimelineData } from '../../types/timeline/core';

/** Number within the complete source row at transfer time, never within a selection. */
export const sourceInstanceLookup = (
  timeline: readonly TimelineData[],
): ((item: TimelineData) => number | undefined) => {
  const counters = new Map<string, number>();
  const byId = new Map<string, { source: TimelineData; index: number } | null>();
  for (const source of [...timeline].sort((a, b) => a.startTime - b.startTime)) {
    const index = (counters.get(source.actionName) ?? 0) + 1;
    counters.set(source.actionName, index);
    byId.set(source.id, byId.has(source.id) ? null : { source, index });
  }
  return (item) => {
    const match = byId.get(item.id);
    if (!match || match.source.actionName !== item.actionName ||
        match.source.startTime !== item.startTime || match.source.endTime !== item.endTime)
      return undefined;
    return match.index;
  };
};
