import type { TimelineData } from '../../../../types/timeline/core';
import type { SCLabel } from '../../../../types/timeline/sportscode';

const sameLabel = (a: SCLabel, b: SCLabel) =>
  (a.group ?? '') === (b.group ?? '') && a.name === b.name;

export const applyLabelsToTimelineSelection = (
  timeline: TimelineData[],
  ids: string[],
  labels: SCLabel[],
  operation?: 'remove',
): TimelineData[] => {
  if (!ids.length || !labels.length) return timeline;
  const selected = new Set(ids);
  let changed = false;
  const result = timeline.map((scene) => {
    if (!selected.has(scene.id)) return scene;
    const current = scene.labels ?? [];
    const next =
      operation === 'remove'
        ? current.filter(
            (entry) => !labels.some((label) => sameLabel(entry, label)),
          )
        : [...current];
    if (operation !== 'remove') {
      for (const label of labels) {
        if (!next.some((entry) => sameLabel(entry, label))) next.push(label);
      }
    }
    if (next.length === current.length) return scene;
    changed = true;
    return { ...scene, labels: next };
  });
  return changed ? result : timeline;
};
