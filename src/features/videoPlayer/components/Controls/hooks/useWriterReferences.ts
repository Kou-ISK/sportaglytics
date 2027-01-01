import type { WriterBinding } from '../domain/linkedLabelWindow';
import {
  useLayoutEffect,
  useMemo,
  useRef,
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
  LabelSourceChoice,
} from '../../../../../types/ipc/codingPanelWindow';
import { writerSignals } from '../domain/linkedLabelWindow';
import { getDueAutomaticRecordingEnd } from '../domain/automaticRecording';
import type { ActiveRecordingSession } from './useActiveRecordings';

type Press = (op:import('../domain/statisticalPush').StatPush,commit:boolean)=>boolean;
interface Publication {
  push?: Press;
  owner: string;
  caption: string;
  layout: CodeWindowLayout;
  revision: number;
  current: () => boolean;
  values: (reader: CodeWindowLayout) => LinkedLabelDocument['reference'];
}

// One registry per package. Publish only the writer's own state. A reader
// cannot cause a publisher to evaluate a second window's script.
export function createWriterGroup() {
  let sources = new Map<string, Publication>();
  let foreground: { key: string } | undefined;
  const observers = new Set<() => void>();
  const listeners = new Set<() => void>();
  return {
    read: () => sources,
    foreground: () => foreground,
    // A -> B -> A must invalidate pending commands for the first A.
    focus(key?: string) {
      if (key === foreground?.key) return;
      foreground = key ? { key } : undefined;
      for (const fn of observers) fn();
    },
    observeFocus(fn: () => void) {
      observers.add(fn);
      return () => { observers.delete(fn); };
    },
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
  direct?: WriterBinding;
  push?: Press;
  group?: WriterGroup;
  writerKey?: string;
  hidden?: boolean;
  revision: number;
  layout: CodeWindowLayout | null;
  scope?: string;
  path?: string;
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
  direct,
  group,
  push,
  writerKey,
  hidden,
  revision,
  layout,
  path,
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
  // Session identities never enter a document. A new opening of the same
  // file is not a continuation of the previous live state.
  const owner = useMemo(
    () => crypto.randomUUID(),
    [scope, revision, visible, path],
  );
  const caption = path?.split(/[\\/]/).pop()?.slice(0, 160) ?? '';
  const [pins, setPins] = useState<{
    token: string;
    ids: Map<string, string>;
  }>();
  const pending = useRef(false);
  useLayoutEffect(() => {
    pending.current = false;
  }, [pins]);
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
      owner,
      caption,
      push:ready?push:undefined,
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
          direct,
        );
        return signals && requestedValues(receiving.buttons, signals);
      },
    };
  }, [
    group,
    push,
    owner,
    caption,
    visible,
    scope,
    layout,
    revision,
    enabled,
    active,
    guards,
    totals,
    direct,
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
    const groups = new Map<string, Publication[]>();
    const choices: LabelSourceChoice[] = [];
    const dependencies: Publication[] = [];
    const values = [];
    let conflict: string | undefined;
    for (const source of sources.values()) {
      const name = source.layout.name;
      // The writer owns recording destinations. A same-name peer cannot
      // replace that owner, even by explicit selection.
      if (name === layout.name)
        return {
          conflict: name,
          reference: { name, entries: [] },
          dependencies,
          choices,
        };
      const candidates = groups.get(name) ?? [];
      candidates.push(source);
      groups.set(name, candidates);
    }
    const selected = pins?.token === reader.token ? pins.ids : undefined;
    for (const [name, candidates] of groups) {
      if (name === reader.layout.name) {
        conflict ??= name;
        continue;
      }
      const pin = selected?.get(name);
      const source = pin
        ? candidates.find((p) => p.owner === pin)
        : candidates.length === 1
          ? candidates[0]
          : undefined;
      if (pin || candidates.length > 1) {
        choices.push({
          name,
          selected: source?.owner,
          options: candidates.map((p) => ({
            id: p.owner,
            title:
              (p.caption || name.slice(0, 160)) + ' · ' + p.owner.slice(0, 8),
          })),
        });
      }
      if (!source) {
        conflict ??= name;
        continue;
      }
      const value = source.values(reader.layout);
      if (!value) continue;
      values.push(value);
      dependencies.push(source);
    }
    const [first, ...additional] = values;
    if (!first && !conflict && !choices.length) return;
    return {
      conflict,
      choices,
      reference: first && additional.length ? { ...first, additional } : first,
      dependencies,
    };
  }, [sources, reader, layout, pins]);
  const reference = selection?.reference;
  const linkedLabels = useMemo(
    () =>
      reader && selection
        ? {
            ...reader,
            reference,
            choices: selection.choices.length ? selection.choices : undefined,
          }
        : reader,
    [reader, reference, selection],
  );
  return {
    chooseSource(name: string, id: string) {
      if (
        !reader ||
        pending.current ||
        sources !== read() ||
        !selection?.choices.some(
          (c) => c.name === name && c.options.some((o) => o.id === id),
        )
      )
        return;
      const ids = new Map(pins?.token === reader.token ? pins.ids : undefined);
      ids.set(name, id);
      // Reject presses from the prior presentation even if React batches
      // the selection and a keystroke in one render.
      pending.current = true;
      setPins({ token: reader.token, ids });
    },
    referenceBadge: publication?.owner.slice(0, 8),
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
      !pending.current &&
      sources === read() &&
      (!selection || selection.dependencies.every((p) => p.current())),
  };
}
