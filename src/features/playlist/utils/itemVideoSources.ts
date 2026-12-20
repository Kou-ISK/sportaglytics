import type { PlaylistItem } from '../../../types/playlist/core';

/** Source-less legacy items inherit the current pair. Never fill an angle
 * from another clip if this item already has its own sources or identities. */
export function itemVideoSources(
  item: PlaylistItem,
  fallback: readonly string[],
): [string | undefined, string | undefined] {
  if (item.slide) return [undefined, undefined];
  if (
    item.videoSource ||
    item.videoSource2 ||
    item.mediaReference ||
    item.mediaReference2
  )
    return [item.videoSource, item.videoSource2];
  return [fallback[0], fallback[1]];
}
