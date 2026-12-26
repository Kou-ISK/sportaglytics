import { useCallback, useEffect, useRef, useState } from 'react';
import type { TimelineData } from '../../../../types/timeline/core';

interface InstanceReviewOptions {
  documentId?: string;
  clock: number;
  playing: boolean;
  seek: (event: Event, time: number) => void;
  setPlaying: (value: boolean) => void;
  revision: number;
  mediaEnd?: number;
  enabled?: boolean;
}

interface Review {
  owner?: string;
  items: TimelineData[];
  index: number;
  revision: number;
}

export function useInstanceReview({
  documentId,
  clock,
  playing,
  seek,
  setPlaying,
  revision,
  mediaEnd = 0,
  enabled = true,
}: InstanceReviewOptions) {
  const current = useRef<Review | null>(null);
  const [active, setActive] = useState<Review | null>(null);
  const entered = useRef(false);

  const stop = useCallback(() => {
    if (!current.current) return;
    current.current = null;
    entered.current = false;
    setActive(null);
    setPlaying(false);
  }, [setPlaying]);

  const move = useCallback(
    (next: Review) => {
      current.current = next;
      entered.current = false;
      setActive(next);
      seek(new Event('instance-review'), next.items[next.index].startTime);
      setPlaying(true);
    },
    [seek, setPlaying],
  );

  const start = useCallback(
    (items: TimelineData[], foreground?: readonly TimelineData[]) => {
      if (!enabled) return;
      const valid = items.filter(
        ({ startTime, endTime }) =>
          Number.isFinite(startTime) &&
          Number.isFinite(endTime) &&
          startTime >= 0 &&
          (mediaEnd <= 0 || startTime < mediaEnd) &&
          endTime > startTime,
      );
      // A second writer or Report can review a different timeline with
      // identical IDs and timestamps. Only original foreground objects qualify.
      const local = new Set(foreground);
      if (valid.length > 0)
        move({
          items: valid,
          index: 0,
          revision,
          ...(valid.every((item) => local.has(item)) && { owner: documentId }),
        });
    },
    [documentId, enabled, mediaEnd, move, revision],
  );

  useEffect(() => {
    const review = current.current;
    if (!review) return;
    if (!enabled || review.revision !== revision) {
      stop();
      return;
    }
    const clip = review.items[review.index];
    if (!entered.current) {
      entered.current = clock >= clip.startTime && clock < clip.endTime;
      return;
    }
    // The package clock may publish its exact end together with playing=false.
    // A manual pause before that boundary must not consume a queued clip.
    const atMediaEnd = mediaEnd > 0 && clock >= mediaEnd;
    if (!atMediaEnd && (!playing || clock < clip.endTime)) return;
    const index = review.index + 1;
    if (index === review.items.length) stop();
    else move({ ...review, index });
  }, [clock, enabled, mediaEnd, move, playing, revision, stop]);

  const currentClip = (): TimelineData | undefined => {
    if (
      !enabled ||
      !active ||
      !documentId ||
      active.owner !== documentId ||
      current.current !== active ||
      revision !== active.revision
    )
      return;
    const clip = active.items[active.index];
    return clock >= clip.startTime && clock < clip.endTime ? clip : undefined;
  };
  return { active, start, stop, currentClip };
}
