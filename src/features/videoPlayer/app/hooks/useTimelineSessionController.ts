import {populateRows} from '../../shared/populateRows';
import { applyLabelsToTimelineSelection } from '../utils/applyLabelsToTimelineSelection';
import type { TimelineCollection } from '../../../../shared/timeline/timelineCollection';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { ChangeEvent, Dispatch, SetStateAction } from 'react';
import { ulid } from 'ulid';
import type {
  NewTimelineData,
  TimelineData,
  TimelineRow,
} from '../../../../types/timeline/core';
import type { TimelineRowSortSpec } from '../../shared/timelineRowSort';
import { sortTimelineRows } from '../../shared/timelineRowSort';
import {
  ensureTimelineRows,
  getDefaultTimelineRowColor,
  moveTimelineRowInList,
  pasteTimelineItemsInRow,
} from '../../shared/timelineRows';
import { appendRecordingNote } from '../../shared/appendRecordingNote';
import { appendRecording } from '../../shared/appendRecording';
import { useTimelineRangeEditing } from './useTimelineRangeEditing';
import type { TimelineRangeEditing } from './useTimelineRangeEditing';
import { appendTimelineData, useTimelineEditing } from './useTimelineEditing';
import { useTimelineHistory } from './useTimelineHistory';
import { useTimelinePersistence } from './useTimelinePersistence';
import type { TimelinePersistenceFeedback } from './useTimelinePersistence';
import { useTimelineSelection } from './useTimelineSelection';

type TimelineSelectionHandler = (
  event: ChangeEvent<HTMLInputElement>,
  id: string,
) => void;

interface UseTimelineSessionControllerResult extends TimelineRangeEditing {
  persistenceFeedback: TimelinePersistenceFeedback | null;
  timelineEditable: boolean;
  loadRevision: number;
  populateCodeRows: (names:string[])=>void;
  bindRecordingNote: (id: string, row: string) => (text: string) => boolean;
  getDocumentId: () => string;
  canEditTimeline: () => boolean;
  selectionRequestId: string | null;
  applySelectionRequest: (
    documentId: string,
    requestId: string,
    ids: string[],
  ) => void;
  timeline: TimelineData[];
  timelineRows: TimelineRow[];
  setTimeline: Dispatch<SetStateAction<TimelineData[]>>;
  canUndo: boolean;
  canRedo: boolean;
  timelineFilePath: string;
  collection?: TimelineCollection;
  prepareCapturePair:(packagePath:string)=>boolean;
  recordingTargets?: import('./useRecordingTargets').RecordingTargets;
  switchTimeline: (name: string) => void;
  setTimelineFilePath: Dispatch<SetStateAction<string>>;
  setPersistedTimeline: Dispatch<SetStateAction<TimelineData[]>>;
  selectedTimelineIdList: string[];
  setSelectedTimelineIdList: Dispatch<SetStateAction<string[]>>;
  getSelectedTimelineId: TimelineSelectionHandler;
  addTimelineData: (
    actionName: string,
    startTime: number,
    endTime: number,
    memo: string,
    actionType?: string,
    actionResult?: string,
    labels?: Array<{ name: string; group: string }>,
    color?: string,
    mergeOverlaps?: boolean,
  ) => string | undefined;
  applyTimelineLabels: (
    ids: string[],
    labels: { name: string; group: string }[],
    operation?: 'remove',
  ) => boolean;
  addTimelineDatas: (items: NewTimelineData[]) => string[];
  addTimelineRow: (name?: string, color?: string) => void;
  updateTimelineRow: (
    id: string,
    updates: Pick<TimelineRow, 'name' | 'color'>,
  ) => void;
  moveTimelineRow: (sourceId: string, targetId: string) => void;
  sortTimelineRows: (spec: TimelineRowSortSpec) => void;
  deleteTimelineRows: (ids: string[]) => void;
  pasteTimelineItemsToRow: (
    items: TimelineData[],
    targetRowId: string,
  ) => string[];
  synchronizeTimelineActionColors: (
    colors: ReadonlyMap<string, string>,
  ) => void;
  deleteTimelineDatas: (idList: string[]) => void;
  updateMemo: (id: string, memo: string) => void;
  updateTimelineRange: (id: string, startTime: number, endTime: number) => void;
  updateTimelineItem: (
    id: string,
    updates: Partial<Omit<TimelineData, 'id'>>,
  ) => void;
  bulkUpdateTimelineItems: (
    ids: string[],
    updates: Partial<Omit<TimelineData, 'id'>>,
  ) => void;
  duplicateTimelineItem: (id: string) => string | null;
  sortTimelineDatas: (column: string, sortDesc: boolean) => void;
  performUndo: () => TimelineData[] | null;
  performRedo: () => TimelineData[] | null;
}

export const useTimelineSessionController =
  (): UseTimelineSessionControllerResult => {
    const buttonColorsRef = useRef<ReadonlyMap<string, string>>(new Map());
    const completeRows = useCallback(
      (items: TimelineData[], rows: TimelineRow[]): TimelineRow[] =>
        ensureTimelineRows(rows, items, buttonColorsRef.current),
      [],
    );
    const {
      persistenceFeedback,
      timelineEditable: persistedEditable,
      loadRevision,
      canEditTimeline: canEditPersistedTimeline,
      getDocumentId,
      timeline: persistedTimeline,
      setTimeline: setPersistedTimeline,
      timelineRows,
      setTimelineRows: setPersistedTimelineRows,
      collection,
      recordingTargets,
      prepareCapturePair,
      switchTimeline,
      timelineFilePath,
      setTimelineFilePath,
    } = useTimelinePersistence({ completeRows });
    const {
      isReady: historyReady,
      timeline,
      canUndo,
      canRedo,
      setTimeline: setTimelineWithHistory,
      undo: undoHistory,
      redo: redoHistory,
    } = useTimelineHistory(persistedTimeline, loadRevision);
    const documentId = getDocumentId();
    const committedHistory = useRef({ documentId, ready: historyReady });
    useLayoutEffect(() => {
      committedHistory.current = { documentId, ready: historyReady };
      return () => {
        committedHistory.current.ready = false;
      };
    }, [documentId, historyReady]);
    const canEditTimeline = useCallback(
      (): boolean =>
        canEditPersistedTimeline() &&
        committedHistory.current.ready &&
        committedHistory.current.documentId === getDocumentId(),
      [canEditPersistedTimeline, getDocumentId],
    );
    const timelineEditable = persistedEditable && historyReady;
    const setTimelineRows = useCallback<
      Dispatch<SetStateAction<TimelineRow[]>>
    >(
      (value) => {
        if (canEditTimeline()) setPersistedTimelineRows(value);
      },
      [canEditTimeline, setPersistedTimelineRows],
    );

    const {
      selectedTimelineIdList,
      setSelectedTimelineIdList,
      getSelectedTimelineId,
      selectionRequestId,
      applySelectionRequest: applyRequestedSelection,
    } = useTimelineSelection(getDocumentId);

    const timelineRef = useRef<TimelineData[]>(timeline);
    const applySelectionRequest = useCallback(
      (documentId: string, requestId: string, ids: string[]): void => {
        if (!canEditTimeline() || documentId !== getDocumentId()) return;
        const available = new Set(timelineRef.current.map((item) => item.id));
        applyRequestedSelection(
          documentId,
          requestId,
          ids.filter((id) => available.has(id)),
        );
      },
      [applyRequestedSelection, canEditTimeline, getDocumentId],
    );

    useLayoutEffect(() => {
      timelineRef.current = timeline;
    }, [timeline]);

    const setTimeline = useCallback<Dispatch<SetStateAction<TimelineData[]>>>(
      (value) => {
        if (!canEditTimeline()) return;
        const next =
          typeof value === 'function' ? value(timelineRef.current) : value;
        timelineRef.current = next;
        setTimelineWithHistory(next);
        setPersistedTimeline(next);
      },
      [canEditTimeline, setPersistedTimeline, setTimelineWithHistory],
    );

    const applyTimelineLabels = useCallback<
      UseTimelineSessionControllerResult['applyTimelineLabels']
    >(
      (ids, labels, operation) => {
        if (!canEditTimeline()) return false;
        const current = timelineRef.current;
        const next = applyLabelsToTimelineSelection(
          current,
          ids,
          labels,
          operation,
        );
        if (next === current) {
          const targets = new Set(ids);
          return current.some((item) => targets.has(item.id));
        }
        setTimeline(next);
        return true;
      },
      [canEditTimeline, setTimeline],
    );

    // Undo of a merge can restore an older interval with exactly the same ID.
    const historyEpoch = useRef(0);
    const bindRecordingNote = useCallback((id: string, row: string) => {
      const epoch = historyEpoch.current;
      const owner = getDocumentId();
      return (text: string) => {
        if (!canEditTimeline() || owner !== getDocumentId() || historyEpoch.current !== epoch) return false;
        const next = appendRecordingNote(timelineRef.current, id, row, text);
        if (!next) return false;
        setTimeline(next);
        return true;
      };
    }, [canEditTimeline, getDocumentId, setTimeline]);

    // History owns the exact array identity. Tie only the rows created at
    // entry to that step; never replace the rest of the user's row list.
    const rowSteps = useRef(new WeakMap<TimelineData[], TimelineRow[]>());
    const populateCodeRows = useCallback((names:string[])=>{
      if(!canEditTimeline())return;
      let added:TimelineRow[]=[];
      setTimelineRows(current=>{
        const next=populateRows(current,names);
        added=next.slice(current.length);
        return next;
      });
      if(!added.length)return;
      const snapshot=timelineRef.current.slice();
      rowSteps.current.set(snapshot,added);
      setTimeline(snapshot);
    },[canEditTimeline,setTimeline,setTimelineRows]);

    const performUndo = useCallback(
      () => {
        if (!canEditTimeline()) return null;
        const added=rowSteps.current.get(timelineRef.current);
        const next = undoHistory();
        if (next && added) {
          const used = new Set(next.map((item) => item.actionName.trim()));
          const original = new Set(added);
          setTimelineRows((rows) =>
            rows.filter((r) => !original.has(r) || used.has(r.name)),
          );
        }
        // A second panel can finish an interval before React commits history.
        if (next) {
          historyEpoch.current++;
          timelineRef.current = next;
        }
        return next;
      },
      [canEditTimeline, undoHistory, setTimelineRows],
    );
    const performRedo = useCallback(
      () => {
        if (!canEditTimeline()) return null;
        const next = redoHistory();
        const added = next && rowSteps.current.get(next);
        if (added)
          setTimelineRows((rows) => {
            const ids = new Set(rows.map((r) => r.id));
            const names = new Set(rows.map((r) => r.name.trim()));
            return [
              ...rows,
              ...added.filter((r) => !ids.has(r.id) && !names.has(r.name)),
            ];
          });
        // A second panel can finish an interval before React commits history.
        if (next) {
          historyEpoch.current++;
          timelineRef.current = next;
        }
        return next;
      },
      [canEditTimeline, redoHistory, setTimelineRows],
    );
    const editing = useTimelineEditing(setTimeline);
    const rangeEditing = useTimelineRangeEditing(
      timelineRef,
      setTimeline,
      setSelectedTimelineIdList,
    );

    useEffect(() => {
      setTimelineRows((current) =>
        ensureTimelineRows(current, timeline, buttonColorsRef.current),
      );
    }, [setTimelineRows, timeline, historyReady]);

    const addTimelineRow = useCallback(
      (requestedName?: string, requestedColor?: string): void => {
        setTimelineRows((current) => {
          const baseName = requestedName?.trim() || '新しい行';
          let name = baseName;
          let suffix = 2;
          const existingNames = new Set(current.map((row) => row.name));
          while (existingNames.has(name)) {
            name = `${baseName} ${suffix}`;
            suffix += 1;
          }
          return [
            ...current,
            {
              id: ulid(),
              name,
              color:
                requestedColor ??
                buttonColorsRef.current.get(name) ??
                getDefaultTimelineRowColor(name),
            },
          ];
        });
      },
      [setTimelineRows],
    );

    const updateTimelineRow = useCallback(
      (id: string, updates: Pick<TimelineRow, 'name' | 'color'>): void => {
        const row = timelineRows.find((candidate) => candidate.id === id);
        if (!row) return;
        const name = updates.name.trim();
        if (!name) return;
        const duplicate = timelineRows.some(
          (candidate) => candidate.id !== id && candidate.name === name,
        );
        if (duplicate) return;

        setTimelineRows((current) =>
          current.map((candidate) =>
            candidate.id === id
              ? { ...candidate, name, color: updates.color }
              : candidate,
          ),
        );
        setTimeline((current) =>
          current.map((item) =>
            item.actionName === row.name
              ? { ...item, actionName: name, color: updates.color }
              : item,
          ),
        );
      },
      [setTimeline, setTimelineRows, timelineRows],
    );

    const moveTimelineRow = useCallback(
      (sourceId: string, targetId: string): void => {
        setTimelineRows((current) =>
          moveTimelineRowInList(current, sourceId, targetId),
        );
      },
      [setTimelineRows],
    );

    const sortRows = useCallback(
      (spec: TimelineRowSortSpec): void => {
        setTimelineRows((current) =>
          sortTimelineRows(current, timelineRef.current, spec),
        );
      },
      [setTimelineRows],
    );

    const deleteTimelineRows = useCallback(
      (ids: string[]): void => {
        if (ids.length === 0) return;
        const deletedNames = new Set(
          timelineRows
            .filter((row) => ids.includes(row.id))
            .map((row) => row.name),
        );
        if (deletedNames.size === 0) return;
        setTimeline((current) =>
          current.filter((item) => !deletedNames.has(item.actionName)),
        );
        setTimelineRows((current) =>
          current.filter((row) => !ids.includes(row.id)),
        );
      },
      [setTimeline, setTimelineRows, timelineRows],
    );

    const pasteTimelineItemsToRow = useCallback(
      (items: TimelineData[], targetRowId: string): string[] => {
        const targetRow = timelineRows.find((row) => row.id === targetRowId);
        if (!targetRow || items.length === 0) return [];
        const pastedIds = items.map(() => ulid());
        setTimeline((current) =>
          pasteTimelineItemsInRow(current, items, targetRow, pastedIds),
        );
        return pastedIds;
      },
      [setTimeline, timelineRows],
    );

    const synchronizeTimelineActionColors = useCallback(
      (colors: ReadonlyMap<string, string>): void => {
        buttonColorsRef.current = colors;
        if (colors.size === 0) return;

        setTimelineRows((current) => {
          let changed = false;
          const next = current.map((row) => {
            const color = colors.get(row.name);
            if (!color || color === row.color) return row;
            changed = true;
            return { ...row, color };
          });
          return changed ? next : current;
        });

        const currentTimeline = timelineRef.current;
        let timelineChanged = false;
        const nextTimeline = currentTimeline.map((item) => {
          const color = colors.get(item.actionName);
          if (!color || color === item.color) return item;
          timelineChanged = true;
          return { ...item, color };
        });
        if (timelineChanged) setTimeline(nextTimeline);
      },
      [setTimeline, setTimelineRows],
    );

    const addTimelineData = useCallback<
      UseTimelineSessionControllerResult['addTimelineData']
    >(
      (...args) => {
        const [
          actionName,
          startTime,
          endTime,
          memo,
          actionType,
          actionResult,
          labels,
          color,
        ] = args;
        const rowColor = timelineRows.find(
          (row) => row.name === actionName,
        )?.color;
        if (!canEditTimeline()) return;
        if (args[8] === true) {
          const current = timelineRef.current;
          const entry = appendTimelineData(current, ulid(), actionName, startTime,
            endTime, memo, actionType, actionResult, labels, color ?? rowColor);
          const result = appendRecording(current, entry, true);
          setTimeline(result.instances);
          return result.id;
        }
        return editing.addTimelineData(
          actionName,
          startTime,
          endTime,
          memo,
          actionType,
          actionResult,
          labels,
          color ?? rowColor,
        );
      },
      [canEditTimeline, editing, timelineRows, setTimeline],
    );

    const addTimelineDatas = useCallback(
      (items: NewTimelineData[]): string[] => {
        if (!canEditTimeline()) return [];
        const resolvedItems = items.map((item) => {
          const rowColor = timelineRows.find(
            (row) => row.name === item.actionName,
          )?.color;
          return {
            ...item,
            color: item.color ?? rowColor,
          };
        });
        return editing.addTimelineDatas(resolvedItems);
      },
      [canEditTimeline, editing, timelineRows],
    );

    return {
      persistenceFeedback,
      populateCodeRows,
      bindRecordingNote,
      timelineEditable,
      loadRevision,
      getDocumentId,
      canEditTimeline,
      selectionRequestId,
      applySelectionRequest,
      timeline,
      timelineRows,
      setTimeline,
      canUndo: timelineEditable && canUndo,
      canRedo: timelineEditable && canRedo,
      collection,
      recordingTargets,
      prepareCapturePair,
      switchTimeline,
      timelineFilePath,
      setTimelineFilePath,
      setPersistedTimeline,
      selectedTimelineIdList,
      setSelectedTimelineIdList,
      getSelectedTimelineId,
      ...editing,
      ...rangeEditing,
      applyTimelineLabels,
      addTimelineData,
      addTimelineDatas,
      addTimelineRow,
      updateTimelineRow,
      moveTimelineRow,
      sortTimelineRows: sortRows,
      deleteTimelineRows,
      pasteTimelineItemsToRow,
      synchronizeTimelineActionColors,
      performUndo,
      performRedo,
    };
  };
