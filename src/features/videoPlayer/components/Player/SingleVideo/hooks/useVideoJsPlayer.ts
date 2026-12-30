import { useCallback, useRef, useState } from 'react';
import { useCachePlayerRegistration } from '../../../PlaybackCache/useCachePlayerRegistration';
import type Player from 'video.js/dist/types/player';
import { useVideoJsInitialization } from './useVideoJsInitialization';
import { useVideoJsSeekControl } from './useVideoJsSeekControl';
import { useVideoJsSourceSync } from './useVideoJsSourceSync';

interface UseVideoJsPlayerParams {
  id: string;
  videoSrc: string;
  allowSeek: boolean;
  retainLocalElement: boolean;
  setMaxSec: (value: number) => void;
  onAspectRatioChange?: (ratio: number) => void;
}

export const useVideoJsPlayer = ({
  id,
  videoSrc,
  allowSeek,
  retainLocalElement,
  setMaxSec,
  onAspectRatioChange,
}: UseVideoJsPlayerParams) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerRef = useRef<Player | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const suppressMetadata = useCachePlayerRegistration(
    playerRef,
    videoSrc,
    isReady,
  );
  const reportOriginalDuration = useCallback(
    (value: number): void => {
      if (!suppressMetadata.current) setMaxSec(value);
    },
    [setMaxSec, suppressMetadata],
  );

  const initialMuteApplied = useRef(false);
  const techErrorHandlerRef = useRef<((event?: Event) => void) | null>(null);
  const metadataHandlerRef = useRef<(() => void) | null>(null);
  const resizeHandlerRef = useRef<(() => void) | null>(null);
  const aspectRatioCallbackRef = useRef(onAspectRatioChange);
  const lastReportedAspectRatioRef = useRef<number | null>(null);

  const techReady = useVideoJsInitialization({
    id,
    videoSrc,
    allowSeek,
    retainLocalElement,
    setMaxSec: reportOriginalDuration,
    setIsReady,
    setDurationSec,
    onAspectRatioChange,
    containerRef,
    videoRef,
    playerRef,
    initialMuteApplied,
    techErrorHandlerRef,
    metadataHandlerRef,
    resizeHandlerRef,
    aspectRatioCallbackRef,
    lastReportedAspectRatioRef,
  });

  useVideoJsSourceSync({
    id,
    videoSrc,
    playerRef,
    setIsReady,
    setDurationSec,
    lastReportedAspectRatioRef,
  });

  useVideoJsSeekControl({
    techReady,
    allowSeek,
    playerRef,
    videoRef,
  });

  return {
    techReady,
    containerRef,
    videoRef,
    playerRef,
    isReady,
    durationSec,
  };
};
