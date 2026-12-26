import type { PlaylistItem } from '../../../types/playlist/core';

/** Only a saved source position can identify the instance. Playlist order cannot. */
export const playlistSourceTitle = (item: PlaylistItem): string => {
  const index = item.sourceInstanceNumber;
  const name = item.actionName || '名称なし';
  return !item.slide && item.timelineItemId && item.actionName &&
    index !== undefined && Number.isSafeInteger(index) && index > 0
    ? `元 #${index} ${name}`
    : name;
};
