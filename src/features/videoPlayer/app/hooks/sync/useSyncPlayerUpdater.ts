import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { VideoSyncData } from '../../../../../types/video/sync';
import {
  getPrimaryPlayerTime,
  syncPlayersToGlobalTime,
} from './syncPlayerAdapter';

interface UseSyncPlayerUpdaterParams {
  videoList: string[];
}

interface UseSyncPlayerUpdaterResult {
  playerForceUpdateKey: number;
  forceUpdateVideoPlayers: (newSyncData: VideoSyncData, isCurrent?: () => boolean) => Promise<void>;
}

export const useSyncPlayerUpdater = ({
  videoList,
}: UseSyncPlayerUpdaterParams): UseSyncPlayerUpdaterResult => {
  const [playerForceUpdateKey, setPlayerForceUpdateKey] = useState(0);

  const revision = useRef(0);
  useLayoutEffect(() => () => { revision.current++; }, [videoList]);

  const forceUpdateVideoPlayers = useCallback(
    (newSyncData: VideoSyncData, isCurrent: () => boolean = () => true): Promise<void> => {
      const request = ++revision.current;
      return new Promise((resolve) => {
        requestAnimationFrame(() => {
          if (request === revision.current && isCurrent()) {
            // Alignment changes frame positions, not the user's play/pause intent.
            syncPlayersToGlobalTime(videoList, newSyncData, getPrimaryPlayerTime());
            setPlayerForceUpdateKey((previous) => previous + 1);
          }
          resolve();
        });
      });
    },
    [videoList],
  );

  return {
    playerForceUpdateKey,
    forceUpdateVideoPlayers,
  };
};
