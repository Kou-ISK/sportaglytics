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
  // Defined only for a bound original. A queued press can otherwise
  // survive an idle -> active -> idle transition or a Toggle change.
  nativeSwitches?: readonly string[],
  routes?: ReadonlyMap<string, unknown>,
) {
  // A resolved PUSH can exist without any stored edge. Bind the origin
  // before its first command arrives, not just after a timer is queued.
  // Use a stable value across ordinary playhead updates.
  const origins = routes?.size ? JSON.stringify([...routes.keys()]) : undefined;
  const ids = useMemo(() => {
    const local = localStartParticipants(layout);
    if (!layout || (!nativeSwitches && !origins)) return local;
    const participants = local ?? new Set<string>();
    if (nativeSwitches) for (const b of layout.buttons) if (b.nativeOrigin) participants.add(b.id);
    if (origins) for (const id of JSON.parse(origins) as string[]) participants.add(id);
    return participants;
  }, [layout, nativeSwitches, origins]);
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
  // A bridge release belongs to a clock segment, not to a button
  // snapshot. Starting a second row must not clear a pending release.
  const segment = useMemo(
    () => ({ position, native, seek }),
    [position, native, seek],
  );
  const usable = ready && (capture || !seeking);
  return useMemo(() => {
    const batch = ids && scope && usable ? crypto.randomUUID() : undefined;
    return {
      batch,
      segment,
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
    segment,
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
