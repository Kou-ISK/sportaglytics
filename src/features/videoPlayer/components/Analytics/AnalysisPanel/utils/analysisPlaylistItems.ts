import type { TimelineData } from '../../../../../../types/timeline/core';
import type { PlaylistItem } from '../../../../../../types/playlist/core';

const createPlaylistItemId = (index: number): string => {
  return globalThis.crypto?.randomUUID?.() ?? `matrix-${Date.now()}-${index}`;
};

export const buildAnalysisPlaylistItems = (entries: TimelineData[]): PlaylistItem[] => {
  const addedAt = Date.now();
  return entries.map((entry, index) => ({
    id: createPlaylistItemId(index),
    timelineItemId: entry.id,
    actionName: entry.actionName,
    startTime: entry.startTime,
    endTime: entry.endTime,
    labels: entry.labels,
    memo: entry.memo,
    addedAt,
  }));
};
