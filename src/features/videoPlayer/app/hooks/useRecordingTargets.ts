import {populateRows} from '../../shared/populateRows';
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import type { RefObject } from 'react';
import type { TimelineCollection } from '../../../../shared/timeline/timelineCollection';
import type {
  TimelineData,
  TimelineDocument,
} from '../../../../types/timeline/core';
import { appendRecordingNote as appendNote } from '../../shared/appendRecordingNote';
import { appendRecording } from '../../shared/appendRecording';
import { ensureTimelineRows } from '../../shared/timelineRows';
import { applyLabelsToTimelineSelection } from '../utils/applyLabelsToTimelineSelection';
import { ulid } from 'ulid';
import {
  appendTimelineData,
  type TimelineEditingHandlers,
} from './useTimelineEditing';

type Step = { name: string; before: TimelineDocument; after: TimelineDocument };
type Change = (doc: TimelineDocument) => TimelineDocument;
type Edit = Change | 'undo' | 'redo';
const MAX_STEPS = 50;

export interface RecordingTargets {
  choices: { lease: string; active: string; names: string[] };
  bind: (name: string) =>
    | {
        name: string;
        timelineRows: TimelineDocument['rows'];
        timeline: TimelineData[];
        populateCodeRows?: (names:string[])=>void;
        bindRecordingNote: (id: string, row: string) => (text: string) => boolean;
        addTimelineData: (
          ...args: [...Parameters<TimelineEditingHandlers['addTimelineData']>, mergeOverlaps?: boolean]
        ) => string | undefined;
        onApplyLabels: (
          ids: string[],
          labels: { group: string; name: string }[],
          operation?: 'remove',
        ) => boolean;
        history: { canUndo: boolean; canRedo: boolean };
        move: (direction: 'undo' | 'redo') => boolean;
      }
    | undefined;
}

// Use the existing package owner's synchronous collection snapshot, autosave
// queue and close barrier. A second file writer could lose a foreground edit.
export function useRecordingTargets(
  collectionRef: RefObject<TimelineCollection | undefined>,
  getDocumentId: () => string,
  canEdit: () => boolean,
): { targets?: RecordingTargets; revision: number } {
  const lease = getDocumentId();
  const collection = collectionRef.current;
  const [revision, notify] = useReducer((v: number) => v + 1, 0);
  const historyEpoch = useRef(new Map<string, number>());
  const undo = useRef<Step[]>([]);
  const redo = useRef<Step[]>([]);
  useLayoutEffect(() => {
    historyEpoch.current.clear();
    undo.current = [];
    redo.current = [];
  }, [lease]);

  const edit = useCallback(
    (name: string, change: Edit): boolean => {
      const current = collectionRef.current;
      if (
        !canEdit() ||
        lease !== getDocumentId() ||
        !current ||
        name === current.active
      )
        return false;
      const entry = current.timelines.find((item) => item.name === name);
      if (!entry) return false;
      const before = entry.document;
      let after: TimelineDocument;
      if (typeof change === 'function') {
        after = change(before);
        if (after === before) return true;
        undo.current = [...undo.current, { name, before, after }].slice(
          -MAX_STEPS,
        );
        redo.current = redo.current.filter((step) => step.name !== name);
      } else {
        const source = change === 'undo' ? undo : redo;
        const dest = change === 'undo' ? redo : undo;
        const step = [...source.current].reverse().find((s) => s.name === name);
        if (!step || before !== (change === 'undo' ? step.after : step.before))
          return false;
        historyEpoch.current.set(name, (historyEpoch.current.get(name) ?? 0) + 1);
        after = change === 'undo' ? step.before : step.after;
        source.current = source.current.filter((item) => item !== step);
        dest.current = [...dest.current, step].slice(-MAX_STEPS);
      }
      collectionRef.current = {
        ...current,
        timelines: current.timelines.map((item) =>
          item === entry ? { ...item, document: after } : item,
        ),
      };
      notify();
      return true;
    },
    [lease, canEdit, getDocumentId, collectionRef],
  );

  const targets = useMemo<RecordingTargets | undefined>(
    () =>
      collection && {
        choices: {
          lease,
          active: collection.active,
          names: collection.timelines.map((item) => item.name),
        },
        bind(name) {
          const entry = collection.timelines.find((item) => item.name === name);
          if (!entry || name === collection.active) return;
          return {
            name,
            timelineRows: entry.document.rows,
            timeline: entry.document.instances,
            history: {
              canUndo: undo.current.some(
                (s) => s.name === name && s.after === entry.document,
              ),
              canRedo: redo.current.some(
                (s) => s.name === name && s.before === entry.document,
              ),
            },
            move: (direction) => edit(name, direction),
            populateCodeRows(names) {
              edit(name, doc=>{
                const rows=populateRows(doc.rows,names);
                return rows===doc.rows?doc:{...doc,rows};
              });
            },
            bindRecordingNote(id, row) {
              const epoch = historyEpoch.current.get(name);
              return (text) => {
                if (epoch !== historyEpoch.current.get(name)) return false;
                let applied = false;
                return edit(name, (doc) => {
                  const instances = appendNote(doc.instances, id, row, text);
                  if (!instances) return doc;
                  applied = true;
                  return { ...doc, instances };
                }) && applied;
              };
            },
            addTimelineData(...args) {
              let id: string | undefined;
              edit(name, (doc) => {
                args[7] ??= doc.rows.find((row) => row.name === args[0])?.color;
                const [action, start, end, memo, type, result, labels, color, merge] = args;
                const item = appendTimelineData(doc.instances, ulid(), action, start, end,
                  memo, type, result, labels, color);
                const recorded = appendRecording(doc.instances, item, merge);
                id = recorded.id;
                const { instances } = recorded;
                const rows = ensureTimelineRows(doc.rows, instances);
                return { ...doc, instances, rows };
              });
              return id;
            },
            onApplyLabels(ids, labels, operation) {
              let exists = false;
              return (
                edit(name, (doc) => {
                  exists = doc.instances.some((scene) =>
                    ids.includes(scene.id),
                  );
                  const instances = applyLabelsToTimelineSelection(
                    doc.instances,
                    ids,
                    labels,
                    operation,
                  );
                  return instances === doc.instances
                    ? doc
                    : { ...doc, instances };
                }) && exists
              );
            },
          };
        },
      },
    [collection, lease, edit],
  );
  return { targets, revision };
}
