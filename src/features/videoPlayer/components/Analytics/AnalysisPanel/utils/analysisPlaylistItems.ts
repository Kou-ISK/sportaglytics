import { buildPlaylistItemsFromTimeline } from '../../../../../../shared/playlist/buildPlaylistItemsFromTimeline';
import type { TimelineData } from '../../../../../../types/timeline/core';
import type { PlaylistItem } from '../../../../../../types/playlist/core';

const createPlaylistItemId = (index: number): string => {
  return globalThis.crypto?.randomUUID?.() ?? `matrix-${Date.now()}-${index}`;
};

export const buildAnalysisPlaylistItems = (
  entries: TimelineData[],
  sourceTimeline: readonly TimelineData[],
): PlaylistItem[] =>
  buildPlaylistItemsFromTimeline(entries, {
    sourceTimeline,
    createId: createPlaylistItemId,
  });
