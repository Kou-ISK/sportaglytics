import type { TimelineData } from '../../../../../../types/timeline/core';
import type {
  ClipExportItem,
  ClipExportScope,
} from '../../../../../../shared/clipExport/clipExportTypes';

import { sourceInstanceLookup } from '../../../../../../shared/timeline/sourceInstance';

export const resolveExportSourceItems = ({
  timeline,
  selectedIds,
  exportScope,
}: {
  timeline: TimelineData[];
  selectedIds: string[];
  exportScope: ClipExportScope;
}): TimelineData[] => {
  if (exportScope !== 'selected') {
    return timeline;
  }

  return timeline.filter((item) => selectedIds.includes(item.id));
};

export const buildExportClips = ({
  timeline,
  sourceItems,
}: {
  timeline: TimelineData[];
  sourceItems: TimelineData[];
}): ClipExportItem[] => {
  const actionIndexLookup = sourceInstanceLookup(timeline);

  return [...sourceItems]
    .sort((a, b) => a.startTime - b.startTime)
    .map((item) => {
      const count = actionIndexLookup(item) ?? 1;

      return {
        id: item.id,
        actionName: item.actionName,
        startTime: item.startTime,
        endTime: item.endTime,
        labels:
          item.labels?.map((label) => ({
            group: label.group || '',
            name: label.name,
          })) || undefined,
        memo: item.memo || undefined,
        actionIndex: count,
      };
    });
};
