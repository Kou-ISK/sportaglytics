import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { CaptureClockSnapshot as Session } from '../../../../../types/liveCapture';
import { readCaptureClock } from '../gateways/codingPanelWindowGateway';
import { useCodingTime } from './useCodingTime';

export function captureSeconds(owner: Session, sample: Session | null): number | null {
  if (!sample || owner.id !== sample.id || owner.packagePath !== sample.packagePath ||
      owner.phase !== 'recording' || sample.phase !== 'recording' ||
      // A configured source that never supplied a segment is not a lost track.
      // At least one recorded track must be live, and none may be interrupted.
      !sample.inputs.some(input => input.segmentCount > 0 && input.phase === 'recording') ||
      sample.inputs.some(input => input.segmentCount > 0 && input.phase !== 'recording') ||
      !Number.isFinite(sample.elapsedSeconds) || sample.elapsedSeconds < 0) return null;
  return sample.elapsedSeconds;
}

// Never interpolate from renderer wall time or use the buffered playback edge.
// Only request samples while the operator explicitly selects the recording clock.
export function useCaptureCodingClock(
  owner: Session | undefined,
  scope: string | undefined,
  revision: number,
  playhead: number | null,
  frozen = false,
) {
  // During the close/save barrier the playhead is intentionally absent.
  // Keep sampling only an already selected capture with identical ownership.
  const [selection, select] = useState<string>();
  const sessionId = owner && captureSeconds(owner, owner) !== null && scope && (playhead !== null || (frozen && selection))
    ? owner.id : undefined;
  const identity = sessionId && JSON.stringify([sessionId, scope, revision, owner?.packagePath]);
  const [halted, halt] = useState(false);
  const reset = useCallback((next?: string) => {
    select(next);
    halt(false);
  }, []);
  const [seconds, setSeconds] = useState<number | null>(null);
  const last = useRef<number | null>(null);
  // A key may arrive after a poll resolves but before React commits the next
  // display frame. Keep the deadline and the time it authorizes inseparable.
  const live = useRef<{ selection: string; time: number; validUntil: number } | null>(null);
  const [fresh, setFresh] = useState(false);
  const enabled = Boolean(selection);
  const matches = enabled && !halted && identity === selection;
  const previous = useRef<{scope?: string; revision: number; sessionId?: string}>({revision});
  const retained = previous.current;
  const interrupted = enabled && !matches && scope !== undefined &&
    retained.scope === scope && retained.revision === revision;
  useLayoutEffect(() => {
    if (!enabled || matches) previous.current = { scope, revision, sessionId };
    else if (!halted) halt(true);
  }, [enabled, matches, scope, revision, sessionId, halted]);
  const source = useRef(owner);
  useLayoutEffect(() => { source.current = owner; }, [owner]);

  useLayoutEffect(() => {
    live.current = null;
    if (!selection || matches) last.current = null;
    setSeconds(null);
    setFresh(false);
    if (!matches || !selection) return;
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    // A pending read can outlast the previous sample. Withdraw the input
    // indicator at that sample's deadline without synthesizing a clock tick,
    // advancing PUSH or treating mere IPC latency as a disconnect.
    let expiry: ReturnType<typeof setTimeout>;
    const expire = () => {
      if (closed) return;
      const remaining = (live.current?.validUntil ?? 0) - performance.now();
      if (remaining > 0) expiry = setTimeout(expire, Math.ceil(remaining));
      else setFresh(false);
    };
    const sample = async () => {
      const started = performance.now();
      const value = await readCaptureClock().catch(() => null);
      if (closed) return;
      clearTimeout(expiry);
      const time = source.current && captureSeconds(source.current, value);
      if (time == null || time < (last.current ?? 0) || performance.now() - started >= 500) {
        live.current = null;
        setSeconds(null);
        setFresh(false);
      } else {
        last.current = time;
        live.current = { selection, time, validUntil: started + 500 };
        setSeconds(time);
        setFresh(true);
        expire();
      }
      // Freshness is measured from request start, so use that same
      // origin for the polling interval. Waiting 200 ms after each
      // reply leaves a 60 ms gap even with two healthy 180 ms reads.
      // Keep a single request in flight, yield on slow responses and
      // retain the normal backoff after an invalid reading.
      const elapsed = performance.now() - started;
      const delay = live.current ? Math.max(16, Math.ceil(200 - elapsed)) : 200;
      timer = setTimeout(() => void sample(), delay);
    };
    void sample();
    return () => {
      closed = true;
      live.current = null;
      clearTimeout(timer);
      clearTimeout(expiry);
    };
  }, [matches, selection]);

  const current = frozen ? null : matches ? seconds : enabled ? null : playhead;
  const read = useCodingTime(current);
  const getCurrentTime = useCallback(() => {
    if (!enabled) return read();
    const tick = live.current;
    return !frozen && matches && tick && tick.selection === selection && performance.now() < tick.validUntil
      ? tick.time : null;
  }, [enabled, frozen, matches, read, selection]);
  return {
    enabled, matches, interrupted, sessionId: interrupted ? retained.sessionId : sessionId,
    current, getCurrentTime, select: reset, identity, last,
    ready: current !== null && (!enabled || fresh),
  };
}
