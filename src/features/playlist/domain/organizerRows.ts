import type { Playlist, PlaylistItem, PlaylistRow } from '../../../types/playlist/core';
import { DEFAULT_PLAYLIST_ROW_NAME, normalizePlaylistDocument } from '../../../shared/playlist/playlistDocument';

export const organizerDocument = (items: PlaylistItem[], rows: PlaylistRow[]): Playlist =>
  normalizePlaylistDocument({
    id: 'playlist-window', name: '', type: 'reference', createdAt: 0, updatedAt: 0,
    items, rows,
  });

export interface OrganizerGroup {
  id: string;
  name: string;
  itemIds: string[];
}

/** Uses the supplied presentation sequence, including a selected subset. */
export const organizerGroups = (items: PlaylistItem[], rows: PlaylistRow[]): OrganizerGroup[] => {
  const document = organizerDocument(items, rows);
  const groups = (document.rows ?? []).map((row): OrganizerGroup => ({
    id: row.id, name: row.name, itemIds: [],
  }));
  const byId = new Map(groups.map((group) => [group.id, group]));
  for (const item of document.items) {
    if (item.rowId) byId.get(item.rowId)?.itemIds.push(item.id);
  }
  return groups;
};

/** Preserve original titles on the automatically named placeholder row in old playlists. */
export const organizerOverlayTitles = (
  items: PlaylistItem[],
  rows: PlaylistRow[],
): Map<string, { name?: string; index: number }> => {
  const titles = new Map<string, { name?: string; index: number }>();
  const media = new Map(items.filter((item) => !item.slide).map((item) => [item.id, item]));
  for (const { id, name, itemIds } of organizerGroups(items, rows)) {
    const placeholder = name === DEFAULT_PLAYLIST_ROW_NAME && id.endsWith(':default-row');
    const counters = new Map<string, number>();
    for (const itemId of itemIds) {
      const item = media.get(itemId);
      if (!item) continue;
      const key = placeholder ? item.actionName : id;
      const index = (counters.get(key) ?? 0) + 1;
      counters.set(key, index);
      titles.set(itemId, { name: placeholder ? undefined : name, index });
    }
  }
  return titles;
};
