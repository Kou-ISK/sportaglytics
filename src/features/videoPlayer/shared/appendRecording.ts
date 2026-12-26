import type { TimelineData } from '../../../types/timeline/core';
import { mergeTimelineItems } from './timelineRangeEditing';

type Recorded = { instances: TimelineData[]; id: string };

// Work only on the positive-overlap component containing the just-completed
// interval. Touching endpoints (e.g. a possession hand-off) never overlap.
export function appendRecording(
  current: TimelineData[],
  entry: TimelineData,
  merge?: boolean,
): Recorded {
  const separate = (): Recorded => ({ instances: [...current, entry], id: entry.id });
  if (!merge) return separate();
  const row = [...current, entry].filter(item =>
    item.actionName === entry.actionName &&
    Number.isFinite(item.startTime) && Number.isFinite(item.endTime) &&
    item.startTime >= 0 && item.endTime > item.startTime,
  ).sort((a, b) => a.startTime - b.startTime);
  let group: TimelineData[] = [];
  let end = -Infinity;
  let included = false;
  for (const item of row) {
    if (item.startTime >= end) {
      if (included) break;
      group = [];
    }
    group.push(item);
    included ||= item === entry;
    end = Math.max(end, item.endTime);
  }
  const anchor = group.find(item => item !== entry);
  if (!included || !anchor) return separate();
  // Share the existing label, note and provenance rules with manual Merge.
  // Keep the earliest pre-existing ID even when a Lead moves the start back.
  const ids = group.map(item => item.id);
  const merged = mergeTimelineItems(group, ids);
  if (merged.length !== 1) return separate();
  const consumed = new Set(ids);
  const combined = { ...merged[0], id: anchor.id };
  return {
    id: anchor.id,
    instances: current.flatMap(item =>
      item.id === anchor.id ? [combined] : consumed.has(item.id) ? [] : [item]),
  };
}
