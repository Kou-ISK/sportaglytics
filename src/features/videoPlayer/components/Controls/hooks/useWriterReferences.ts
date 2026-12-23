import {
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  requestedValues,
  requestedWindows,
} from '../../../../../shared/codeWindowScript/windowValues';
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

// One registry per package. Publish only the writer's own state. A reader
// cannot cause a publisher to evaluate a second window's script.
export function createWriterGroup() {
  let sources = new Map<string, Publication>();
  const listeners = new Set<() => void>();
  return {
    read: () => sources,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    publish(key: string, next?: Publication) {
      if (sources.get(key) === next) return;
      sources = new Map(sources);
      if (next) sources.set(key, next);
      else sources.delete(key);
      for (const fn of listeners) fn();
    },
  };
}

export type WriterGroup = ReturnType<typeof createWriterGroup>;
const absent = () => undefined;
const noop = () => absent;

interface WriterState {
  group?: WriterGroup;
  writerKey?: string;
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
  group,
  writerKey,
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
  const key = writerKey ?? 'main';
  const visible = writerKey ? !hidden : open;
  const watching = reader && visible ? group : undefined;
  // Keep a label's generation tied to the publishers its script actually
  // names. Unrelated windows may be toggled during the same keystroke.
  const read = useMemo(() => {
    if (!watching || !reader || !layout) return absent;
    const names = requestedWindows(reader.layout.buttons);
    names.add(layout.name);
    let snapshot = new Map<string, Publication>();
    return () => {
      const matches = new Map<string, Publication>();
      for (const [id, source] of watching.read()) {
        if (
          id !== key &&
          source.revision === revision &&
          names.has(source.layout.name)
        )
          matches.set(id, source);
      }
      if (
        matches.size !== snapshot.size ||
        [...matches].some(([id, source]) => snapshot.get(id) !== source)
      )
        snapshot = matches;
      return snapshot;
    };
  }, [watching, reader, layout, revision, key]);
  const sources = useSyncExternalStore(watching?.subscribe ?? noop, read);
  // A new props array with identical counts must not start a publication loop.
  const totals = counts && JSON.stringify(counts);
  const publication = useMemo((): Publication | undefined => {
    if (
      !group ||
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
    group,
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
    if (!group) return;
    group.publish(key, publication);
    return () => {
      if (group.read().get(key) === publication) group.publish(key);
    };
  }, [group, key, publication]);

  const selection = useMemo(() => {
    if (!sources || !reader || !layout) return;
    const unique = new Map<string, Publication | null>();
    for (const source of sources.values()) {
      const name = source.layout.name;
      // A duplicate owner must invalidate even a local reference to it.
      if (name === layout.name)
        return {
          conflict: name,
          reference: { name, entries: [] },
          dependencies: [],
        };
      unique.set(name, unique.has(name) ? null : source);
    }
    const dependencies: Publication[] = [];
    const values = [];
    for (const [name, source] of unique) {
      if (!source || name === reader.layout.name) continue;
      const value = source.values(reader.layout);
      if (!value) continue;
      values.push(value);
      dependencies.push(source);
    }
    const [first, ...additional] = values;
    const conflict = [...unique].find(([name, source]) =>
      !source || name === reader.layout.name)?.[0];
    if (!first && !conflict) return;
    return {
      conflict,
      reference: first && additional.length ? { ...first, additional } : first,
      dependencies,
    };
  }, [sources, reader, layout]);
  const reference = selection?.reference;
  const linkedLabels = useMemo(
    () => (reader && reference ? { ...reader, reference } : reader),
    [reader, reference],
  );
  return {
    conflict: selection?.conflict,
    writerVisible: Boolean(visible),
    linkedLabels,
    reference,
    setOpen: (visible: boolean) => {
      // Invalidate before the next IPC, even when React batches closed and
      // pressed messages. Reopening in that batch needs a fresh generation.
      if (!visible) group?.publish(key);
      setOpen((previous) => (visible ? (previous ?? {}) : undefined));
    },
    current: () =>
      sources === read() &&
      (!selection || selection.dependencies.every((p) => p.current())),
  };
}
