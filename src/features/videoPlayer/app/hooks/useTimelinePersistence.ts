import {
  useRecordingTargets,
  type RecordingTargets,
} from './useRecordingTargets';
import {
  withActiveDocument,
  type TimelineCollection,
} from '../../../../shared/timeline/timelineCollection';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  TimelineData,
  TimelineRow,
} from '../../../../types/timeline/core';
import {
  readTimelineFile,
  writeTimelineFile,
} from '../gateways/timelineImportExportGateway';
import { registerTimelineCloseHandler } from '../gateways/timelineCloseGateway';
import { isWithinPackageJsonSizeLimit } from '../../../../shared/packageJsonLimits';
import {
  parseTimelineDocument,
  serializeTimelineDocument,
} from '../utils/timelineDocument';

export interface TimelinePersistenceFeedback {
  kind: 'load-error' | 'save-error';
  message: string;
  onRetry: () => void;
}

interface UseTimelinePersistenceResult {
  persistenceFeedback: TimelinePersistenceFeedback | null;
  timelineEditable: boolean;
  loadRevision: number;
  collection?: TimelineCollection;
  recordingTargets?: RecordingTargets;
  prepareCapturePair: (packagePath: string) => boolean;
  switchTimeline: (name: string) => void;
  canEditTimeline: () => boolean;
  getDocumentId: () => string;
  timeline: TimelineData[];
  setTimeline: React.Dispatch<React.SetStateAction<TimelineData[]>>;
  timelineRows: TimelineRow[];
  setTimelineRows: React.Dispatch<React.SetStateAction<TimelineRow[]>>;
  timelineFilePath: string;
  setTimelineFilePath: React.Dispatch<React.SetStateAction<string>>;
}

interface TimelinePersistenceOptions {
  completeRows?: (
    timeline: TimelineData[],
    rows: TimelineRow[],
  ) => TimelineRow[];
}

export const useTimelinePersistence = ({
  completeRows,
}: TimelinePersistenceOptions = {}): UseTimelinePersistenceResult => {
  const [ownerInstanceId] = useState(() => crypto.randomUUID());
  const documentGeneration = useRef(0);
  const getDocumentId = useCallback(
    (): string => `${ownerInstanceId}:${documentGeneration.current}`,
    [ownerInstanceId],
  );
  const [timeline, updateTimeline] = useState<TimelineData[]>([]);
  const [timelineRows, updateTimelineRows] = useState<TimelineRow[]>([]);
  // Capture edits synchronously, including a close request before React commits.
  const timelineRef = useRef<TimelineData[]>([]);
  const rowsRef = useRef<TimelineRow[]>([]);
  const closingRef = useRef(false);
  const completeRowsRef = useRef(completeRows);
  completeRowsRef.current = completeRows;
  const [timelineFilePath, updateTimelineFilePath] = useState('');
  const filePathRef = useRef('');
  const collectionRef = useRef<TimelineCollection | undefined>(undefined);
  const [timelineEditable, setTimelineEditable] = useState(false);
  const [loadRevision, setLoadRevision] = useState(0);
  const timelineLoadedRef = useRef(false);
  const timelinePersistedSnapshotRef = useRef('[]');
  const saveTimerRef = useRef<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [retrySaveKey, setRetrySaveKey] = useState(0);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const generationRef = useRef(0);
  const pendingWritesRef = useRef(0);
  const canEditTimeline = useCallback(
    () =>
      Boolean(filePathRef.current) &&
      timelineLoadedRef.current &&
      !closingRef.current,
    [],
  );
  const background = useRecordingTargets(
    collectionRef,
    getDocumentId,
    canEditTimeline,
  );
  const setTimelineFilePath: UseTimelinePersistenceResult['setTimelineFilePath'] =
    useCallback((value) => {
      if (closingRef.current) return;
      const next =
        typeof value === 'function' ? value(filePathRef.current) : value;
      if (next === filePathRef.current) return;
      documentGeneration.current += 1;
      filePathRef.current = next;
      timelineLoadedRef.current = false;
      setTimelineEditable(false);
      updateTimelineFilePath(next);
    }, []);
  const retryRead = useCallback(() => {
    if (closingRef.current) return;
    documentGeneration.current += 1;
    timelineLoadedRef.current = false;
    setTimelineEditable(false);
    setReloadKey((key) => key + 1);
  }, []);
  const retrySave = useCallback(() => setRetrySaveKey((key) => key + 1), []);

  const setTimeline: UseTimelinePersistenceResult['setTimeline'] = useCallback(
    (value) => {
      if (!timelineLoadedRef.current || closingRef.current) return;
      const next =
        typeof value === 'function' ? value(timelineRef.current) : value;
      timelineRef.current = next;
      updateTimeline(next);
    },
    [],
  );
  const setTimelineRows: UseTimelinePersistenceResult['setTimelineRows'] =
    useCallback((value) => {
      if (!timelineLoadedRef.current || closingRef.current) return;
      const next = typeof value === 'function' ? value(rowsRef.current) : value;
      rowsRef.current = next;
      updateTimelineRows(next);
    }, []);

  const clearSaveTimer = useCallback((): void => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  const saveSnapshot = useCallback(
    (
      filePath: string,
      snapshot: string,
      generation: number,
    ): Promise<boolean> => {
      pendingWritesRef.current += 1;
      const completion = writeQueueRef.current.then(async () => {
        try {
          if (
            generation !== generationRef.current ||
            !timelineLoadedRef.current
          )
            return false;
          if (snapshot !== timelinePersistedSnapshotRef.current) {
            if (!(await writeTimelineFile(filePath, snapshot)))
              throw new Error('Timeline write failed');
            if (generation !== generationRef.current) return false;
            timelinePersistedSnapshotRef.current = snapshot;
          }
          setSaveError(null);
          return true;
        } catch (error: unknown) {
          console.error('Failed to export timeline:', error);
          if (generation === generationRef.current)
            setSaveError(
              !isWithinPackageJsonSizeLimit(snapshot)
                ? 'タイムラインの保存サイズが16 MiB（UTF-8）の上限を超えています。既存ファイルは変更せず、編集内容は画面に保持しています。必要な内容をエクスポートして保管し、変更を取り消すかメモ・場面の量を減らしてから保存を再試行してください。'
                : 'タイムラインの変更を保存できませんでした。変更は画面に残っています。保存先の接続・空き容量・アクセス権を確認し、保存を再試行してください。',
            );
          return false;
        } finally {
          pendingWritesRef.current -= 1;
        }
      });
      writeQueueRef.current = completion.then(() => undefined);
      return completion;
    },
    [],
  );

  const flushBeforeClose = useCallback(async (): Promise<boolean> => {
    closingRef.current = true;
    setTimelineEditable(false);
    clearSaveTimer();
    // A failed/unfinished initial read cannot have accepted edits. Never turn it
    // into an empty write; still wait for any previously submitted work.
    if (!filePathRef.current || !timelineLoadedRef.current) {
      await writeQueueRef.current;
      return true;
    }
    // Row derivation normally happens in the session's effect. Closing can
    // precede that commit, so complete its metadata before freezing the snapshot.
    const rows =
      completeRowsRef.current?.(timelineRef.current, rowsRef.current) ??
      rowsRef.current;
    rowsRef.current = rows;
    updateTimelineRows(rows);
    return saveSnapshot(
      filePathRef.current,
      serializeTimelineDocument(
        timelineRef.current,
        rows,
        collectionRef.current,
      ),
      generationRef.current,
    );
  }, [clearSaveTimer, saveSnapshot]);

  const resumeAfterCancelledClose = useCallback((): void => {
    closingRef.current = false;
    setTimelineEditable(
      Boolean(filePathRef.current) && timelineLoadedRef.current,
    );
  }, []);

  useEffect(
    () =>
      registerTimelineCloseHandler(flushBeforeClose, resumeAfterCancelledClose),
    [flushBeforeClose, resumeAfterCancelledClose],
  );

  useEffect(() => {
    timelineLoadedRef.current = false;
    generationRef.current += 1;
    collectionRef.current = undefined;
    setLoadRevision((revision) => revision + 1);
    setTimelineEditable(false);
    setLoadError(null);
    setSaveError(null);
    timelinePersistedSnapshotRef.current = '[]';

    if (!timelineFilePath) {
      timelineRef.current = [];
      rowsRef.current = [];
      updateTimeline([]);
      updateTimelineRows([]);
      timelineLoadedRef.current = true;
      return;
    }

    let cancelled = false;
    const loadingDocumentId = getDocumentId();
    const loadTimeline = async () => {
      try {
        const text = await readTimelineFile(timelineFilePath);
        if (!text) {
          throw new Error('Timeline file is empty or not accessible');
        }
        if (cancelled || loadingDocumentId !== getDocumentId()) return;
        const parsed = parseTimelineDocument(text);
        // Invalidate the loading lease before enabling writes. A committed owner
        // must adopt the loaded document before it can accept editing commands.
        documentGeneration.current += 1;
        // 旧配列形式は読み込み時だけ移行し、ユーザーが編集するまでは書き換えない。
        collectionRef.current = parsed.collection;
        timelinePersistedSnapshotRef.current = parsed.snapshot;
        timelineLoadedRef.current = true;
        setTimelineEditable(!closingRef.current);
        timelineRef.current = parsed.timeline;
        rowsRef.current = parsed.rows;
        updateTimeline(parsed.timeline);
        updateTimelineRows(parsed.rows);
      } catch (error) {
        if (cancelled || loadingDocumentId !== getDocumentId()) return;
        console.error('タイムラインの読み込みに失敗しました:', error);
        // A failed read is never a new empty document and must never enable autosave.
        timelineLoadedRef.current = false;
        timelineRef.current = [];
        rowsRef.current = [];
        setLoadError(
          'タイムラインを読み込めませんでした。自動保存を停止し、原本を保持しています。接続・アクセス権・形式を確認して再読み込みしてください。',
        );
        updateTimeline([]);
        updateTimelineRows([]);
      }
    };

    void loadTimeline();

    return () => {
      cancelled = true;
    };
  }, [timelineFilePath, reloadKey, getDocumentId]);

  useEffect(() => {
    if (!timelineFilePath || !timelineLoadedRef.current || closingRef.current) {
      return;
    }

    const nextSnapshot = serializeTimelineDocument(
      timeline,
      timelineRows,
      collectionRef.current,
    );
    if (
      nextSnapshot === timelinePersistedSnapshotRef.current &&
      pendingWritesRef.current === 0
    ) {
      setSaveError(null);
      return;
    }

    clearSaveTimer();

    const generation = generationRef.current;
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void saveSnapshot(timelineFilePath, nextSnapshot, generation);
    }, 300);

    return clearSaveTimer;
  }, [
    timeline,
    timelineFilePath,
    timelineRows,
    retrySaveKey,
    background.revision,
    clearSaveTimer,
    saveSnapshot,
  ]);

  const switchTimeline = useCallback(
    (name: string) => {
      const collection = collectionRef.current;
      const next = collection?.timelines.find((entry) => entry.name === name);
      if (
        !canEditTimeline() ||
        !collection ||
        !next ||
        name === collection.active
      )
        return;
      clearSaveTimer();
      const rows =
        completeRowsRef.current?.(timelineRef.current, rowsRef.current) ??
        rowsRef.current;
      const retained = withActiveDocument(collection, {
        version: 2,
        rows,
        instances: timelineRef.current,
      });
      collectionRef.current = { ...retained, active: name };
      documentGeneration.current += 1;
      timelineRef.current = next.document.instances;
      rowsRef.current = next.document.rows;
      updateTimeline(next.document.instances);
      updateTimelineRows(next.document.rows);
      setLoadRevision((revision) => revision + 1);
      void saveSnapshot(
        filePathRef.current,
        JSON.stringify(collectionRef.current),
        generationRef.current,
      );
    },
    [canEditTimeline, clearSaveTimer, saveSnapshot],
  );

  // Explicit operator action on the active app-owned capture only. Converting
  // the collection must not switch the foreground, reset the clock or fork writes.
  const owner = getDocumentId();
  const prepareCapturePair = useCallback(
    (packagePath: string): boolean => {
      const path = packagePath.replaceAll('\\', '/');
      if (
        !canEditTimeline() ||
        getDocumentId() !== owner ||
        collectionRef.current ||
        !/\.stpkg$/i.test(path) ||
        filePathRef.current.replaceAll('\\', '/') !== path + '/timeline.json'
      )
        return false;
      const rows =
        completeRowsRef.current?.(timelineRef.current, rowsRef.current) ??
        rowsRef.current;
      collectionRef.current = {
        version: 3,
        active: 'メイン',
        timelines: [
          {
            name: 'メイン',
            document: { version: 2, instances: timelineRef.current, rows },
          },
          { name: 'サブ', document: { version: 2, rows: [], instances: [] } },
        ],
      };
      clearSaveTimer();
      retrySave();
      return true;
    },
    [canEditTimeline, clearSaveTimer, getDocumentId, owner, retrySave],
  );

  const persistenceFeedback = useMemo<TimelinePersistenceFeedback | null>(
    () =>
      loadError
        ? { kind: 'load-error', message: loadError, onRetry: retryRead }
        : saveError
          ? { kind: 'save-error', message: saveError, onRetry: retrySave }
          : null,
    [loadError, saveError, retryRead, retrySave],
  );
  return {
    persistenceFeedback,
    collection: collectionRef.current,
    recordingTargets: background.targets,
    prepareCapturePair,
    switchTimeline,
    timelineEditable,
    loadRevision,
    canEditTimeline,
    getDocumentId,
    timeline,
    setTimeline,
    timelineRows,
    setTimelineRows,
    timelineFilePath,
    setTimelineFilePath,
  };
};
