import { useContext, useEffect, useState } from 'react';
import { NotificationContext } from '../../../../../../contexts/NotificationContext';
import { registerYouTubeTech } from './youtubeTech';

// Register once for the current player. Never re-create an active local
// player when an earlier online source finishes loading in the background.
export function useVideoJsTechReady(
  type: 'video/mp4' | 'video/youtube',
  formattedSource: string,
): boolean {
  const [registered, setRegistered] = useState(false);
  const techReady = type !== 'video/youtube' || registered;
  const notify = useContext(NotificationContext)?.error;
  useEffect(() => {
    if (techReady) return;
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
  }, [techReady, formattedSource, notify]);
  return techReady;
}
