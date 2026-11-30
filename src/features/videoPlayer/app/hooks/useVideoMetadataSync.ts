import { useEffect } from 'react';
import type { VideoSyncData } from '../../../../types/video/sync';
import {
  readVideoMetadataPackageName,
  saveVideoMetadataSyncData,
  setVideoWindowTitle,
} from '../gateways/videoMetadataGateway';

type UseVideoMetadataSyncParams = {
  metaDataConfigFilePath: string;
  syncData: VideoSyncData | undefined;
};

export const useVideoMetadataSync = ({
  metaDataConfigFilePath,
  syncData,
}: UseVideoMetadataSyncParams): void => {
  useEffect(() => {
    (async () => {
      try {
        if (!metaDataConfigFilePath || !syncData) {
          return;
        }

        await saveVideoMetadataSyncData(metaDataConfigFilePath, syncData);
      } catch (error) {
        console.error('[useVideoMetadataSync] saveSyncData failed', error);
      }
    })();
  }, [metaDataConfigFilePath, syncData]);

  useEffect(() => {
    if (!metaDataConfigFilePath) {
      setVideoWindowTitle('');
      return;
    }

    // The legacy envelope also stores metadata in <package>/.metadata/config.json.
    const parts = metaDataConfigFilePath.split(/[/\\]/);
    const fallbackName = parts.at(-3)?.replace(/\.stpkg$/i, '') ?? '';
    setVideoWindowTitle(fallbackName);
    let current = true;
    void readVideoMetadataPackageName(metaDataConfigFilePath).then(
      (packageName) => {
        if (current && packageName?.trim()) setVideoWindowTitle(packageName);
      },
    );
    return () => {
      current = false;
    };
  }, [metaDataConfigFilePath]);
};
