import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { getNativePlayback } from '../../../shared/nativePlayback/nativePlaybackRegistry';
import type {
  CodeWindowLayout,
  CodeWindowButton,
} from '../../../../../types/settings/coreTypes';
import type { PushSequence } from '../domain/nativePush';
import type { ActiveRecordingSession } from './useActiveRecordings';
import type { CompleteRecording } from './useRecordingCompletion';
import type { useActionButtonInteractions } from './useActionButtonInteractions';

export type PushClock = {
  current: number | null;
  revision: number;
  layout: CodeWindowLayout | null;
  clock?: string;
  capture: boolean;
  usable: boolean;
  captureId?: string;
  phase?: string;
};

type Owner = { id: string; token: string };
type Job = {
  steps: PushSequence['steps'];
  owners: Owner[];
  stopToken?: string;
  due: number;
  previous: number;
  native: ReturnType<typeof getNativePlayback>;
  revision?: number;
};
type Params = {
  clock?: PushClock;
  scope?: string;
  sessions: RefObject<Record<string, ActiveRecordingSession>>;
  keyOf: (id: string) => string | undefined;
  resolve: (
    id: string,
  ) => { name: string; button: CodeWindowButton } | undefined;
  unavailable?: ReadonlySet<string>;
  currentTime: () => number | null;
  start: ReturnType<typeof useActionButtonInteractions>['handleActionClick'];
  complete: CompleteRecording;
  warn: (message: string) => void;
};

// Only the owner of active recordings can advance a program. Deadlines use
// the selected coding clock, never a renderer timeout or a saved JSON field.
export function usePushSequence({
  clock,
  scope,
  sessions,
  keyOf,
  resolve,
  unavailable,
  currentTime,
  start,
  complete,
  warn,
}: Params): {
  interrupt: (id: string) => void;
  press: (id: string, route: PushSequence) => void;
} {
  const queue = useRef<Job[]>([]);
  const usable = clock?.usable && clock.current !== null;
  const capture = clock?.capture;
  useLayoutEffect(() => {
    queue.current = [];
    const seek = () => {
      if (!capture) queue.current = [];
    };
    window.addEventListener('video-seek-start', seek);
    return () => {
      window.removeEventListener('video-seek-start', seek);
      queue.current = [];
    };
  }, [
    scope,
    clock?.revision,
    clock?.layout,
    clock?.clock,
    capture,
    clock?.captureId,
    clock?.phase,
    usable,
  ]);

  const interrupt = useCallback((id: string) => {
    // Includes a manual start followed by a stop between two clock samples.
    queue.current = queue.current.filter(
      (job) =>
        !job.owners.some((owner) => owner.id === id) &&
        !job.steps.some((step) => step.targetId === id),
    );
  }, []);
  const token = useCallback(
    (id: string) => {
      const key = keyOf(id);
      return key === undefined
        ? undefined
        : sessions.current[key]?.liveNote?.id;
    },
    [keyOf, sessions],
  );
  const begin = useCallback(
    (id: string, at: number): Owner | undefined => {
      const row = resolve(id);
      if (
        !row?.button.nativeOrigin ||
        unavailable?.has(id) ||
        keyOf(id) !== undefined
      )
        return;
      if (sessions.current[row.name]) {
        warn('この名前のコードはすでに記録中です');
        return;
      }
      const { name, button } = row;
      start(
        '',
        { action: name, types: [], results: [] },
        name,
        button.color,
        id,
        button.leadTimeSeconds,
        button.lagTimeSeconds,
        undefined,
        undefined,
        { time: at, isolated: true },
      );
      const opened = token(id);
      if (opened) return { id, token: opened };
    },
    [resolve, unavailable, keyOf, token, sessions, start, warn],
  );

  const advance = useCallback(
    (job: Job, position: number) => {
      if (
        !Number.isFinite(position) ||
        position < job.previous ||
        (!capture &&
          (job.native !== getNativePlayback() ||
            job.native?.hasConfirmedSeek === false ||
            job.native?.seekRevision !== job.revision)) ||
        job.owners.some((owner) => token(owner.id) !== owner.token)
      )
        return;
      job.previous = position;
      // Strictly shrinking suffix of a validated acyclic path. A late sample
      // can cross more than one deadline. Anchor each to its predecessor.
      while (job.steps.length) {
        const [step, ...remaining] = job.steps;
        const id = step.targetId;
        if (
          unavailable?.has(id) ||
          (step.down
            ? keyOf(id) !== undefined
            : !job.stopToken || token(id) !== job.stopToken)
        )
          return;
        if (position < job.due) {
          queue.current.push(job);
          return;
        }
        if (!step.down) {
          const key = keyOf(id);
          if (key === undefined) return;
          // Manual editing accepts a reversed range. An automatic release
          // must never convert a backward seek into a new historical clip.
          if (!(job.due > sessions.current[key]?.startTime)) {
            warn('自動終了時刻が記録開始以前のため、記録を継続します。');
            return;
          }
          complete(key, undefined, job.due);
          return;
        }
        const owner = begin(id, job.due);
        if (!owner) return;
        job.owners.push(owner);
        job.steps = remaining;
        if (remaining.length) job.due += remaining[0].seconds;
      }
    },
    [capture, token, keyOf, unavailable, complete, begin, sessions, warn],
  );

  useLayoutEffect(() => {
    if (!queue.current.length) return;
    const pending = queue.current;
    queue.current = [];
    const position = currentTime();
    if (!usable || position === null) return;
    for (const job of pending.sort((a, b) => a.due - b.due))
      advance(job, position);
  }, [clock?.current, usable, advance, currentTime]);

  const press = useCallback(
    (id: string, route: PushSequence) => {
      const at = currentTime();
      if (at === null || !Number.isFinite(at) || !scope) return;
      const active = keyOf(id);
      if (active !== undefined) {
        complete(active, undefined, at);
        return;
      }
      const native = capture ? null : getNativePlayback();
      if (!usable || (native && !native.hasConfirmedSeek)) {
        warn('連動記録を開始するにはシークまたは逆再生を終了してください。');
        return;
      }
      const first = route.steps[0];
      if (!first) return;
      for (const step of route.steps) {
        const target = resolve(step.targetId);
        if (!target?.button.nativeOrigin || unavailable?.has(step.targetId))
          return;
        if (
          step.down &&
          keyOf(step.targetId) === undefined &&
          sessions.current[target.name]
        ) {
          warn('この名前のコードはすでに記録中です');
          return;
        }
      }
      const stopToken = first.down ? undefined : token(first.targetId);
      const owner = begin(id, at);
      if (!owner) return;
      advance(
        {
          steps: route.steps,
          owners: [owner],
          stopToken,
          previous: at,
          due: at + first.seconds,
          native,
          revision: native?.seekRevision,
        },
        at,
      );
    },
    [
      currentTime,
      scope,
      keyOf,
      complete,
      usable,
      warn,
      resolve,
      unavailable,
      sessions,
      token,
      begin,
      capture,
      advance,
    ],
  );
  return { interrupt, press };
}
