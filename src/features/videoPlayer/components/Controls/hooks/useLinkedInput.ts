import type { ActiveRecordingSession } from './useActiveRecordings';
import { localStartParticipants } from '../../../../../types/settings/independentStarts';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { getNativePlayback } from '../../../shared/nativePlayback/nativePlaybackRegistry';

export function useLinkedInput(
  layout: CodeWindowLayout | null,
  scope: string | undefined,
  revision: number,
  sessions: Record<string, ActiveRecordingSession>,
  capture: boolean,
  session: string | undefined,
  ready: boolean,
  seeking: boolean,
) {
  const ids = useMemo(() => localStartParticipants(layout), [layout]);
  // A timeline click or keyboard seek may never enter drag mode. Fence
  // commands synchronously, even before React commits the new clock.
  const serial = useRef(0);
  const [position, setPosition] = useState(0);
  useLayoutEffect(() => {
    if (!ids || capture) return;
    const invalidate = () => setPosition(++serial.current);
    window.addEventListener('video-seek-start', invalidate);
    return () => window.removeEventListener('video-seek-start', invalidate);
  }, [ids, capture]);
  const native = ids && !capture ? getNativePlayback() : null;
  const seek = native?.seekRevision;
  const usable = ready && (capture || !seeking);
  return useMemo(() => {
    const batch = ids && scope && usable ? crypto.randomUUID() : undefined;
    return {
      batch,
      seekSequence: batch && !capture ? position : undefined,
      includes: (id: string) => ids?.has(id) ?? false,
      current: () => {
        if (!batch) return false;
        if (capture) return true;
        return (
          position === serial.current &&
          native === getNativePlayback() &&
          (!native || (native.hasConfirmedSeek && native.seekRevision === seek))
        );
      },
    };
    // Identity changes also invalidate a queued press after cancel/restart,
    // timeline replacement or switching clocks at the very same position.
  }, [
    ids,
    scope,
    revision,
    sessions,
    capture,
    session,
    usable,
    native,
    seek,
    position,
  ]);
}
