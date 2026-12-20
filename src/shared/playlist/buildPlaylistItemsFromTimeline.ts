import type { PlaylistItem } from '../../types/playlist/core';
import type { TimelineData } from '../../types/timeline/core';

import { sourceInstanceLookup } from '../timeline/sourceInstance';

interface VideoSourcePair {
  primary?: string | null;
  secondary?: string | null;
}

interface BuildPlaylistItemsOptions {
  now?: () => number;
  createId?: (index: number) => string;
  sourceTimeline?: readonly TimelineData[];
  videoSources?: VideoSourcePair;
}

export const buildPlaylistItemsFromTimeline = (
  items: TimelineData[],
  options: BuildPlaylistItemsOptions = {},
): PlaylistItem[] => {
  const now = options.now ?? Date.now;
  const createId = options.createId ?? (() => crypto.randomUUID());
  const addedAt = now();

  const numberOf = sourceInstanceLookup(options.sourceTimeline ?? []);
  return items.map((item, index) => ({
    id: createId(index),
    sourceInstanceNumber: numberOf(item),
    timelineItemId: item.id,
    actionName: item.actionName,
    startTime: item.startTime,
    endTime: item.endTime,
    labels: item.labels,
    note: item.memo,
    addedAt,
    videoSource: options.videoSources?.primary ?? undefined,
    videoSource2: options.videoSources?.secondary ?? undefined,
  }));
};
