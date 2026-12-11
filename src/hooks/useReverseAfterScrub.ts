import { useCallback, useLayoutEffect, useRef } from 'react';
import type { ReversePlaybackRate } from './useContinuousReversePlayback';

type PendingScrub = () => Promise<number | null> | undefined;

/** A held key can outlive the paint fence for a slider or ruler seek.
 * Only its current owner may start from the confirmed destination. */
export const useReverseAfterScrub = (
  pendingScrub: PendingScrub,
  begin: (rate: ReversePlaybackRate, fromTime?: number) => void,
  cancel: () => void,
  finish: () => void,
) => {
  const revision = useRef(0);
  useLayoutEffect(
    () => () => {
      revision.current++;
    },
    [pendingScrub],
  );
  const startReversePlayback = useCallback(
    (rate: ReversePlaybackRate) => {
      const request = ++revision.current;
      const pending = pendingScrub();
      if (!pending) {
        begin(rate);
        return;
      }
      void pending.then((position) => {
        if (position !== null && revision.current === request)
          begin(rate, position);
      });
    },
    [begin, pendingScrub],
  );
  const stopReversePlayback = useCallback(() => {
    revision.current++;
    cancel();
  }, [cancel]);
  const finishReversePlayback = useCallback(() => {
    revision.current++;
    finish();
  }, [finish]);
  return { startReversePlayback, stopReversePlayback, finishReversePlayback };
};
