import {
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { requestedValues } from '../../../../../shared/codeWindowScript/windowValues';
import { compatibleLabelPair } from '../../../../../types/settings/linkedLabelPair';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import type {
  ActiveCodeGuard,
  ButtonCount,
  LinkedLabelDocument,
} from '../../../../../types/ipc/codingPanelWindow';
import { writerSignals } from '../domain/linkedLabelWindow';
import { getDueAutomaticRecordingEnd } from '../domain/automaticRecording';
import type { ActiveRecordingSession } from './useActiveRecordings';

interface Publication {
  layout: CodeWindowLayout;
  revision: number;
  current: () => boolean;
  values: (reader: CodeWindowLayout) => LinkedLabelDocument['reference'];
}

// Just two publishers, owned by one package runtime and destroyed with it.
// A publication never reads its sibling, preventing reverse dependencies.
function slot() {
  let value: Publication | undefined;
  const listeners = new Set<() => void>();
  return {
    read: () => value,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    publish(next?: Publication) {
      if (value === next) return;
      value = next;
      for (const fn of listeners) fn();
    },
  };
}

export const createWriterPair = () => ({ main: slot(), additional: slot() });
export type WriterPair = ReturnType<typeof createWriterPair>;
const absent = () => undefined;
const noop = () => absent;

interface WriterState {
  pair?: WriterPair;
  secondary: boolean;
  hidden?: boolean;
  revision: number;
  layout: CodeWindowLayout | null;
  scope?: string;
  enabled: boolean;
  active: string[];
  guards: ActiveCodeGuard[];
  counts?: ButtonCount[];
  recordings: Record<string, ActiveRecordingSession>;
  latest: React.RefObject<Record<string, ActiveRecordingSession>>;
  switchesCurrent: () => boolean;
  now: () => number | null;
  duration: () => number | null;
  reader?: LinkedLabelDocument;
}

export function useWriterReferences({
  pair,
  secondary,
  hidden,
  revision,
  layout,
  scope,
  enabled,
  active,
  guards,
  counts,
  recordings,
  latest,
  switchesCurrent,
  now,
  duration,
  reader,
}: WriterState) {
  const [open, setOpen] = useState<object>();
  const mine = secondary ? pair?.additional : pair?.main;
  const other = secondary ? pair?.main : pair?.additional;
  const visible = secondary ? !hidden : open;
  const watching = reader && visible ? other : undefined;
  const source = useSyncExternalStore(
    watching?.subscribe ?? noop,
    watching?.read ?? absent,
  );
  // A new props array with identical counts must not start a publication loop.
  const totals = counts && JSON.stringify(counts);
  const publication = useMemo((): Publication | undefined => {
    if (
      !mine ||
      !visible ||
      !scope ||
      !layout ||
      !layout.name.trim() ||
      layout.name.trim() !== layout.name
    )
      return;
    const ready =
      enabled &&
      Object.values(recordings).every((s) => s.source?.scope === scope);
    return {
      layout,
      revision,
      current() {
        const time = now();
        return (
          ready &&
          time !== null &&
          switchesCurrent() &&
          latest.current === recordings &&
          Object.values(recordings).every(
            (s) =>
              getDueAutomaticRecordingEnd(s, time, duration() ?? undefined) ===
              null,
          )
        );
      },
      values(receiving) {
        if (!ready || !compatibleLabelPair(layout, receiving)) return;
        const signals = writerSignals(
          layout,
          active,
          guards,
          totals ? (JSON.parse(totals) as ButtonCount[]) : undefined,
        );
        return signals && requestedValues(receiving.buttons, signals);
      },
    };
  }, [
    mine,
    visible,
    scope,
    layout,
    revision,
    enabled,
    active,
    guards,
    totals,
    recordings,
    switchesCurrent,
    latest,
    now,
    duration,
  ]);
  useLayoutEffect(() => {
    if (!mine) return;
    mine.publish(publication);
    return () => {
      if (mine.read() === publication) mine.publish();
    };
  }, [mine, publication]);

  const reference = useMemo(() => {
    if (!source || !reader || !layout || source.revision !== revision) return;
    // A duplicate writer title cannot be resolved by choosing the closest
    // window. Retain the collision even if one writer isn't in Code mode.
    if (source.layout.name === layout.name)
      return { name: layout.name, entries: [] };
    if (source.layout.name === reader.layout.name) return;
    return source.values(reader.layout);
  }, [source, reader, layout, revision]);
  const linkedLabels = useMemo(
    () => (reader && reference ? { ...reader, reference } : reader),
    [reader, reference],
  );
  return {
    linkedLabels,
    reference,
    setOpen: (visible: boolean) => {
      // Invalidate before the next IPC, even when React batches closed and
      // pressed messages. Reopening in that batch needs a fresh generation.
      if (!visible) mine?.publish();
      setOpen((previous) => (visible ? (previous ?? {}) : undefined));
    },
    current: () =>
      !reference ||
      (source !== undefined && other?.read() === source && source.current()),
  };
}
