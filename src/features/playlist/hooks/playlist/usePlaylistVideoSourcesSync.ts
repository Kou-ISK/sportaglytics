import { itemVideoSources } from '../../utils/itemVideoSources';
import { useEffect } from 'react';
import type { PlaylistItem } from '../../../../types/playlist/core';
import { arrayShallowEqual } from '../../utils/arrayEqual';

interface UsePlaylistVideoSourcesSyncParams {
  currentItem: PlaylistItem | null;
  videoSources: string[];
  setVideoSources: React.Dispatch<React.SetStateAction<string[]>>;
}

export const usePlaylistVideoSourcesSync = ({
  currentItem,
  videoSources,
  setVideoSources,
}: UsePlaylistVideoSourcesSyncParams) => {
  useEffect(() => {
    if (!currentItem) return;
    const [primary, secondary] = itemVideoSources(currentItem, videoSources);
    if (!primary) return;
    const pair = secondary ? [primary, secondary] : [primary];
    if (!arrayShallowEqual(pair, videoSources)) setVideoSources(pair);
  }, [currentItem, setVideoSources, videoSources]);
};
