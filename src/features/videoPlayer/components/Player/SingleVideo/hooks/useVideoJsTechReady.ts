import { useContext, useEffect, useState } from 'react';
import { NotificationContext } from '../../../../../../contexts/NotificationContext';
import {
  currentVideoJs,
  loadVideoJs,
} from '../../../../shared/videojs/videoJsRuntime';
import { registerYouTubeTech } from './youtubeTech';

// Register once for the current player. Never re-create an active local
// player when an earlier online source finishes loading in the background.
export function useVideoJsTechReady(
  type: 'video/mp4' | 'video/youtube',
  formattedSource: string,
) {
  const [engine, setEngine] = useState(currentVideoJs);
  const [registered, setRegistered] = useState(false);
  const techReady = type !== 'video/youtube' || registered;
  const notify = useContext(NotificationContext)?.error;
  useEffect(() => {
    if (engine) return;
    let active = true;
    void loadVideoJs().then(
      (ready) => {
        // The library is itself callable. Do not pass it as a state updater.
        if (active) setEngine(() => ready);
      },
      () => {
        if (active) notify?.('映像の再生機能を読み込めませんでした。');
      },
    );
    return () => {
      active = false;
    };
  }, [engine, formattedSource, notify]);
  useEffect(() => {
    if (!engine || techReady) return;
    let active = true;
    void registerYouTubeTech().then(
      () => {
        if (active) setRegistered(true);
      },
      () => {
        if (active) notify?.('YouTube 再生機能を読み込めませんでした。');
      },
    );
    return () => {
      active = false;
    };
  }, [engine, techReady, formattedSource, notify]);
  return techReady ? engine : undefined;
}
