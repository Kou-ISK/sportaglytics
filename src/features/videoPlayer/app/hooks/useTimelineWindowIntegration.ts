import { namedCounts, type NamedCount } from '../../../../shared/timeline/namedCounts';
import { summarizeOpen } from '../../../../shared/timeline/openReport';
import { canLocate, locateReportScene } from './locateReportScene';
import type { LabelNavigation, LabelRows, LabelStep } from '../../../../types/ipc/labelNavigation';
import type { TimelineCollection } from '../../../../shared/timeline/timelineCollection';
import { normalizeTimelineData } from '../../../../utils/scTimelineConverter';
import type { VideoSeekMode } from '../../../../types/video/seek';
import { usePlaybackAudioSelections } from './usePlaybackAudioSelections';
import { createTimelineWindowSeek } from './timelineWindowSeek';
import { getNativePlayback } from '../../shared/nativePlayback/nativePlaybackRegistry';
import type { TimelinePersistenceFeedback } from './useTimelinePersistence';
import type {
  AngleSyncSnapshot,
  AngleSyncCommand,
} from '../../../../types/ipc/angleSync';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import type { HotkeyConfig } from '../../../../types/settings/coreTypes';
import type { CaptureTimelineState } from '../../../../types/liveCapture';
import type {
  TimelineData,
  TimelineRow,
} from '../../../../types/timeline/core';
import type { TimelineWindowCommand } from '../../../../types/ipc/timelineWindow';
import { buildTimelineRowSortMoves } from '../../shared/timelineRowSort';
import {
  closeTimelineWindow,
  openTimelineWindow,
  subscribeTimelineWindowCommand,
  subscribeTimelineWindowVisibility,
  syncTimelineWindow,
  syncTimelineWindowClock,
} from '../gateways/timelineWindowGateway';

interface UseTimelineWindowIntegrationParams {
  labelNavigation?: LabelNavigation;
  onLabelRows?: (request?: LabelRows) => void;
  onLabelStep?: (step: LabelStep) => void;
  persistenceFeedback?: TimelinePersistenceFeedback | null;
  liveCapture?: CaptureTimelineState;
  onGoLive?: () => void;
  angleSync?: AngleSyncSnapshot;
  onAngleSyncCommand: (command: AngleSyncCommand) => void;
  onAngleSyncSeekRelative: (seconds: number) => void;
  isFileSelected: boolean;
  timelineEditable: boolean;
  timeline: TimelineData[];
  frontTimelineName?: string;
  reportCollection?: TimelineCollection;
  reportPlaybackBusy?: boolean;
  rows: TimelineRow[];
  maxSec: number;
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  selectedIds: string[];
  selectionRequestId: string | null;
  getDocumentId: () => string;
  canEditTimeline: () => boolean;
  onSelectionRequest: (
    documentId: string,
    requestId: string,
    ids: string[],
  ) => void;
  teamNames: string[];
  videoSources: string[];
  hotkeys: HotkeyConfig[];
  hotkeyHandlers: Record<string, () => void>;
  hotkeyKeyUpHandlers: Record<string, () => void>;
  onSeek: (time: number, mode?: VideoSeekMode) => void;
  onSelectionChange: (ids: string[]) => void;
  onDeleteItems: (ids: string[]) => void;
  onUpdateMemo: (id: string, memo: string) => void;
  onUpdateRange: (id: string, startTime: number, endTime: number) => void;
  onUpdateItem: (
    id: string,
    updates: Partial<Omit<TimelineData, 'id'>>,
  ) => void;
  onBulkUpdateItems: (
    ids: string[],
    updates: Partial<Omit<TimelineData, 'id'>>,
  ) => void;
  onSplitItem: (id: string, time: number) => void;
  onMergeItems: (ids: string[]) => void;
  onDuplicateItem: (id: string) => string | null;
  onCreateItem: (
    actionName: string,
    startTime: number,
    endTime: number,
    color: string,
  ) => void;
  onAddRow: (name?: string, color?: string) => void;
  onUpdateRow: (
    id: string,
    updates: Pick<TimelineRow, 'name' | 'color'>,
  ) => void;
  onMoveRow: (sourceId: string, targetId: string) => void;
  onDeleteRows: (ids: string[]) => void;
  onPasteItems: (items: TimelineData[], targetRowId: string) => string[];
  onUndo: () => void;
  onRedo: () => void;
  onReviewInstances?: (items: TimelineData[]) => void;
  onAddToPlaylist: (items: TimelineData[], sourceTimeline: readonly TimelineData[]) => void;
}

export const useTimelineWindowIntegration = (
  params: UseTimelineWindowIntegrationParams,
): { open: () => Promise<void> } => {
  const audioSelections = usePlaybackAudioSelections(params.videoSources);
  const paramsRef = useRef(params);
  const previewOwner = useRef<{
    controller: NonNullable<ReturnType<typeof getNativePlayback>>;
    revision: number;
  } | null>(null);
  useLayoutEffect(() => {
    paramsRef.current = params;
  }, [params]);
  const queries = useRef(new Map<number | undefined, {documentId:string; values:NamedCount[]}>());
  const reportTargets = useRef(
    new Map<
      number | undefined,
      { documentId: string; name: string } | undefined
    >(),
  );
  const active = useRef(false);
  const syncVersion = useRef(0);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const documentId = params.getDocumentId();
  const editable = params.timelineEditable;
  const seekEpoch = useMemo(
    () => ({}),
    [
      params.currentTime,
      params.maxSec,
      params.videoSources,
      params.angleSync,
      params.isFileSelected,
    ],
  );
  const seekEpochRef = useRef(seekEpoch);
  seekEpochRef.current = seekEpoch;

  const payload = useMemo(
    () => ({
      persistence: params.persistenceFeedback
        ? {
            kind: params.persistenceFeedback.kind,
            message: params.persistenceFeedback.message,
          }
        : undefined,
      liveCapture: params.liveCapture,
      angleSync: params.angleSync,
      frontTimelineName: params.frontTimelineName,
      documentId,
      labelNavigation: editable ? params.labelNavigation : undefined,
      selectionRequestId: editable ? params.selectionRequestId : null,
      timeline: editable ? params.timeline : [],
      rows: editable ? params.rows : [],
      maxSec: params.maxSec,
      currentTime: params.currentTime,
      isPlaying: params.isPlaying,
      playbackRate: params.playbackRate,
      selectedIds: editable ? params.selectedIds : [],
      teamNames: params.teamNames,
      videoSources: params.videoSources,
      audioSelections,
      hotkeys: params.hotkeys,
      updatedAt: Date.now(),
    }),
    [
      documentId,
      editable,
      params.labelNavigation,
      params.selectionRequestId,
      audioSelections,
      params.persistenceFeedback,
      params.liveCapture,
      params.angleSync,
      params.currentTime,
      params.hotkeys,
      params.isPlaying,
      params.maxSec,
      params.playbackRate,
      params.rows,
      params.selectedIds,
      params.teamNames,
      params.frontTimelineName,
      params.timeline,
      params.videoSources,
    ],
  );
  const payloadRef = useRef(payload);
  useLayoutEffect(() => {
    payloadRef.current = payload;
  }, [payload]);
  const lastClockSyncAtRef = useRef(0);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resolveReportSource = useCallback((reportView?: number) => {
    const owner = paramsRef.current;
    const selection = reportTargets.current.get(reportView);
    const collection = owner.reportCollection;
    const name =
      selection?.documentId === owner.getDocumentId() &&
      collection?.timelines.some((t) => t.name === selection.name)
        ? selection.name
        : (owner.frontTimelineName ?? '');
    const alternate =
      name === owner.frontTimelineName
        ? undefined
        : collection?.timelines.find((t) => t.name === name)?.document;
    return {
      name,
      timeline: !owner.timelineEditable
        ? []
        : alternate
          ? alternate.instances.map((item) =>
              normalizeTimelineData(item, 'preserve'),
            )
          : owner.timeline,
      rows: !owner.timelineEditable ? [] : (alternate?.rows ?? owner.rows),
      reportSources: collection
        ? {
            names: collection.timelines.map((t) => t.name),
            switchable:
              !owner.reportPlaybackBusy &&
              owner.timelineEditable &&
              !owner.angleSync &&
              !owner.liveCapture,
          }
        : undefined,
    };
  }, []);

  const syncReport = useCallback(() => {
    if (!reportTargets.current.size || !active.current) return;
    const payload = payloadRef.current;
    if (payload.documentId !== paramsRef.current.getDocumentId()) return;
    const owner = paramsRef.current;
    const openReport = owner.timelineEditable && !payload.persistence
      ? summarizeOpen(owner.frontTimelineName, owner.timeline, owner.reportCollection)
      : undefined;
    for(const reportView of reportTargets.current.keys()){
      const source = resolveReportSource(reportView);
      const requested = queries.current.get(reportView);
      const scoped = openReport && requested && requested.documentId === payload.documentId
        ? {...openReport, named:namedCounts(owner.frontTimelineName,owner.timeline,owner.reportCollection,requested.values)}
        : openReport;
      syncTimelineWindow({
        reportView,
        ...payload,
        syncVersion: syncVersion.current,
        reportOnly: true,
        openReport: scoped,
        reportCanLocate: canLocate(paramsRef.current, source.name),
        frontTimelineName: source.name,
        timeline: source.timeline,
        rows: source.rows,
        reportSources: source.reportSources,
      });
    }
  }, [resolveReportSource]);

  const syncLatest = useCallback((): void => {
    if (!paramsRef.current.isFileSelected) return;
    if (
      !active.current ||
      payloadRef.current.documentId !== paramsRef.current.getDocumentId() ||
      syncVersion.current >= Number.MAX_SAFE_INTEGER
    )
      return;
    syncTimelineWindow({
      ...payloadRef.current,
      syncVersion: ++syncVersion.current,
    });
    syncReport();
  }, [syncReport]);

  const syncLatestClock = useCallback((): void => {
    const current = paramsRef.current;
    if (!current.isFileSelected) return;
    syncTimelineWindowClock({
      currentTime: current.currentTime,
      isPlaying: current.isPlaying,
      playbackRate: current.playbackRate,
      updatedAt: Date.now(),
    });
    lastClockSyncAtRef.current = Date.now();
  }, []);

  const open = useCallback(async (): Promise<void> => {
    await openTimelineWindow();
    syncLatest();
  }, [syncLatest]);

  useEffect(() => {
    return subscribeTimelineWindowVisibility((isOpen) => {
      if (isOpen) return;
      paramsRef.current.onLabelRows?.();
      window.dispatchEvent(new Event('timeline-window-preview-end'));
      const owner = previewOwner.current;
      previewOwner.current = null;
      if (
        owner &&
        owner.controller === getNativePlayback() &&
        owner.revision === owner.controller.seekRevision
      )
        owner.controller.finishPreview();
    });
  }, []);

  useEffect(() => {
    if (params.isFileSelected) {
      void openTimelineWindow({ activate: false }).then(syncLatest);
      return;
    }
    void closeTimelineWindow();
  }, [syncLatest, params.isFileSelected]);

  useEffect(() => {
    syncLatest();
  }, [
    audioSelections,
    params.frontTimelineName,
    params.reportPlaybackBusy,
    params.reportCollection,
    params.persistenceFeedback,
    params.liveCapture,
    params.angleSync,
    params.hotkeys,
    params.isFileSelected,
    params.isPlaying,
    params.maxSec,
    params.playbackRate,
    params.rows,
    params.selectedIds,
    params.labelNavigation,
    params.selectionRequestId,
    documentId,
    editable,
    params.teamNames,
    params.timeline,
    params.videoSources,
    syncLatest,
  ]);

  useEffect(() => {
    if (!params.isFileSelected) return;
    const remaining = Math.max(
      0,
      80 - (Date.now() - lastClockSyncAtRef.current),
    );
    if (remaining === 0) {
      // A new frame may arrive before an overdue timeout gets a turn.
      // Its immediate update supersedes the pending send of the same clock.
      if (syncTimerRef.current !== null) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      syncLatestClock();
      return;
    }
    if (syncTimerRef.current === null) {
      syncTimerRef.current = setTimeout(() => {
        syncTimerRef.current = null;
        syncLatestClock();
      }, remaining);
    }
  }, [params.currentTime, params.isFileSelected, syncLatestClock]);

  useEffect(
    () => () => {
      if (syncTimerRef.current !== null) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    },
    [],
  );

  useEffect(() => {
    const seek = createTimelineWindowSeek(() => {
      const current = paramsRef.current;
      return {
        epoch: seekEpochRef.current,
        currentTime: current.currentTime,
        maxSec: current.maxSec,
        videoSources: current.videoSources,
        onSeek: current.onSeek,
        nativeCommandTime: current.angleSync
          ? undefined
          : getNativePlayback()?.seekCommandTime,
      };
    });
    return subscribeTimelineWindowCommand((command: TimelineWindowCommand) => {
      const current = paramsRef.current;
      switch (command.type) {
        case 'show-capture-controls':
          void window.electronAPI?.liveCapture.open();
          return;
        case 'go-live':
          current.onGoLive?.();
          break;
        case 'angle-sync':
          current.onAngleSyncCommand(command.command);
          break;
        case 'retry-persistence':
          current.persistenceFeedback?.onRetry();
          break;
        case 'report-count-queries':
          if (reportTargets.current.has(command.reportView) &&
              command.documentId === current.getDocumentId()) {
            if (command.queries.length) queries.current.set(command.reportView, {
              documentId:command.documentId,values:command.queries,
            });
            else queries.current.delete(command.reportView);
            syncReport();
          }
          break;
        case 'report-subscribe':
          queries.current.delete(command.reportView);
          if (command.active) {
            reportTargets.current.set(
              command.reportView,
              command.target
                ? { documentId: current.getDocumentId(), name: command.target }
                : undefined,
            );
            syncLatest();
          } else reportTargets.current.delete(command.reportView);
          break;
        case 'report-switch-source':
          if (
            reportTargets.current.has(command.reportView) &&
            current.canEditTimeline() &&
            !current.angleSync &&
            !current.reportPlaybackBusy &&
            !current.liveCapture &&
            current.getDocumentId() === command.documentId &&
            current.reportCollection?.timelines.some(
              (t) => t.name === command.name,
            )
          ) {
            reportTargets.current.set(command.reportView, {
              documentId: command.documentId,
              name: command.name,
            });
            syncReport();
          }
          break;
        case 'report-evidence': {
          if (
            !current.canEditTimeline() ||
            command.documentId !== current.getDocumentId() ||
            !reportTargets.current.has(command.reportView)
          )
            break;
          const source = resolveReportSource(command.reportView);
          if (source.name !== command.source) break;
          if (command.action === 'locate') {
            locateReportScene(current,command,syncVersion.current);
            break;
          }
          const byId = new Map(source.timeline.map((item) => [item.id, item]));
          const items = command.ids.flatMap((id) => byId.get(id) ?? []);
          if (!items.length || items.length !== command.ids.length) break;
          if (command.action === 'play') current.onReviewInstances?.(items);
          else if (command.action === 'playlist')
            current.onAddToPlaylist(items, source.timeline);
          else if (source.name === current.frontTimelineName) {
            current.onLabelRows?.();
            current.onSelectionRequest(
              command.documentId,
              crypto.randomUUID(),
              command.ids,
            );
          }
          break;
        }
        case 'request-sync':
          syncLatest();
          break;
        case 'seek':
          if (current.angleSync) {
            current.onSeek(command.time);
            break;
          }
          seek(command);
          {
            const controller = getNativePlayback();
            previewOwner.current =
              command.seekMode === 'preview' && controller
                ? { controller, revision: controller.seekRevision }
                : null;
          }
          break;
        case 'seek-relative':
          if (current.angleSync) {
            current.onAngleSyncSeekRelative(command.seconds);
            break;
          }
          seek(command);
          break;
        case 'label-step':
          current.onLabelStep?.(command);
          break;
        case 'selection-change':
          if (
            !current.canEditTimeline() ||
            command.documentId !== current.getDocumentId()
          )
            break;
          current.onLabelRows?.(command.labelRows);
          current.onSelectionRequest(
            command.documentId,
            command.requestId,
            command.ids,
          );
          break;
        case 'strip-contents': {
          if (!current.canEditTimeline() || command.documentId !== current.getDocumentId()) break;
          const ids = new Set(command.ids);
          if (!ids.size || ids.size !== command.ids.length ||
              current.timeline.filter(item => ids.has(item.id)).length !== ids.size) break;
          current.onBulkUpdateItems(command.ids, { labels: [], memo: '', reviewFlags: [] });
          break;
        }
        case 'delete-items':
          if (
            !current.canEditTimeline() ||
            command.documentId !== current.getDocumentId()
          )
            break;
          current.onDeleteItems(command.ids);
          break;
        case 'update-memo':
          current.onUpdateMemo(command.id, command.memo);
          break;
        case 'update-range':
          current.onUpdateRange(command.id, command.startTime, command.endTime);
          break;
        case 'update-item':
          current.onUpdateItem(command.id, command.updates);
          break;
        case 'bulk-update-items':
          current.onBulkUpdateItems(command.ids, command.updates);
          break;
        case 'split-item':
          current.onSplitItem(command.id, command.time);
          break;
        case 'merge-items':
          current.onMergeItems(command.ids);
          break;
        case 'duplicate-item': {
          const id = current.onDuplicateItem(command.id);
          if (id) current.onSelectionChange([id]);
          break;
        }
        case 'create-item':
          current.onCreateItem(
            command.actionName,
            command.startTime,
            command.endTime,
            command.color,
          );
          break;
        case 'add-row':
          current.onAddRow(command.name, command.color);
          break;
        case 'update-row':
          current.onUpdateRow(command.id, command.updates);
          break;
        case 'move-row':
          current.onMoveRow(command.sourceId, command.targetId);
          break;
        case 'sort-rows':
          buildTimelineRowSortMoves(
            current.rows,
            current.timeline,
            command.spec,
          ).forEach((move) => current.onMoveRow(move.sourceId, move.targetId));
          break;
        case 'delete-rows':
          current.onDeleteRows(command.ids);
          break;
        case 'paste-items': {
          const ids = current.onPasteItems(command.items, command.targetRowId);
          current.onSelectionChange(ids);
          break;
        }
        case 'undo':
          current.onUndo();
          break;
        case 'redo':
          current.onRedo();
          break;
        case 'review-instances':
        case 'add-to-playlist': {
          if (
            command.documentId !== undefined &&
            command.documentId !== current.getDocumentId()
          )
            break;
          const byId = new Map(current.timeline.map((item) => [item.id, item]));
          const items = command.ids
            .map((id) => byId.get(id))
            .filter((item): item is TimelineData => item !== undefined);
          if (command.type === 'review-instances')
            current.onReviewInstances?.(items);
          else if (items.length) current.onAddToPlaylist(items, current.timeline);
          break;
        }
        case 'hotkey-key-down':
          current.hotkeyHandlers[command.hotkeyId]?.();
          break;
        case 'hotkey-key-up':
          current.hotkeyKeyUpHandlers[command.hotkeyId]?.();
          break;
      }
    });
  }, [resolveReportSource, syncReport, syncLatest]);
  return { open };
};
