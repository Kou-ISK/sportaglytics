import type { VideoSeekMode } from '../../../../types/video/seek';
import type { AngleSyncCommand } from '../../../../types/ipc/angleSync';
import { useAngleSyncHotkeys } from './sync/useAngleSyncHotkeys';
import { useCallback, useMemo } from 'react';
import { useTimelineWindowSnapshot } from './useTimelineWindowSnapshot';
import { useGlobalHotkeys } from '../../../../hooks/useGlobalHotkeys';
import type {
  TimelineData,
  TimelineRow,
  TimelineRowSortSpec,
} from '../../../../types/timeline/core';
import { sendTimelineWindowCommand } from '../gateways/timelineWindowGateway';

const useTimelineWindowControllerState = () => {
  const {
    snapshot,
    select: onSelectionChange,
    onLabelRowTab,
    previewTime,
  } = useTimelineWindowSnapshot();

  const hotkeyHandlers = useMemo<Record<string, () => void>>(() => {
    if (!snapshot) return {};
    return Object.fromEntries(
      snapshot.hotkeys.map((hotkey) => [
        hotkey.id,
        () =>
          sendTimelineWindowCommand({
            type: 'hotkey-key-down',
            hotkeyId: hotkey.id,
          }),
      ]),
    );
  }, [snapshot]);
  const keyUpHandlers = useMemo<Record<string, () => void>>(() => {
    if (!snapshot) return {};
    return Object.fromEntries(
      snapshot.hotkeys.map((hotkey) => [
        hotkey.id,
        () =>
          sendTimelineWindowCommand({
            type: 'hotkey-key-up',
            hotkeyId: hotkey.id,
          }),
      ]),
    );
  }, [snapshot]);
  useGlobalHotkeys(snapshot?.hotkeys ?? [], hotkeyHandlers, keyUpHandlers, 'workspace');

  const onAngleSyncCommand = useCallback((command: AngleSyncCommand): void => {
    sendTimelineWindowCommand({ type: 'angle-sync', command });
  }, []);
  useAngleSyncHotkeys(
    !!snapshot?.angleSync,
    onAngleSyncCommand,
    snapshot?.hotkeys ?? [],
  );
  const send = sendTimelineWindowCommand;
  const onSeek = useCallback(
    (time: number, seekMode?: VideoSeekMode): void => {
      previewTime(time);
      send({ type: 'seek', time, ...(seekMode ? { seekMode } : {}) });
    },
    [previewTime],
  );
  const onUpdateItem = useCallback(
    (id: string, updates: Partial<Omit<TimelineData, 'id'>>) =>
      send({ type: 'update-item', id, updates }),
    [],
  );
  const onBulkUpdateItems = useCallback(
    (ids: string[], updates: Partial<Omit<TimelineData, 'id'>>) =>
      send({ type: 'bulk-update-items', ids, updates }),
    [],
  );
  const onUpdateRow = useCallback(
    (id: string, updates: Pick<TimelineRow, 'name' | 'color'>) =>
      send({ type: 'update-row', id, updates }),
    [],
  );
  const onSortRows = useCallback((spec: TimelineRowSortSpec): void => {
    send({ type: 'sort-rows', spec });
  }, []);

  if (!snapshot) return null;
  return {
    persistenceFeedback: snapshot.persistence
      ? {
          ...snapshot.persistence,
          onRetry: (): void => send({ type: 'retry-persistence' }),
        }
      : null,
    liveCapture: snapshot.liveCapture,
    onGoLive: (): void => send({ type: 'go-live' }),
    onShowCapture: (): void => send({ type: 'show-capture-controls' }),
    angleSync: snapshot.angleSync,
    hotkeys: snapshot.hotkeys,
    canSync: !snapshot.liveCapture && snapshot.videoSources.length > 1,
    onStartSync: (): void =>
      send({ type: 'hotkey-key-down', hotkeyId: 'toggle-manual-mode' }),
    isPlaying: snapshot.isPlaying,
    onAngleSyncCommand,
    timeline: snapshot.timeline,
    documentId: snapshot.documentId,
    timelineRows: snapshot.rows,
    maxSec: snapshot.maxSec,
    currentTime: snapshot.currentTime,
    selectedTimelineIdList: snapshot.selectedIds,
    labelNavigation: snapshot.labelNavigation,
    onLabelStep: send,
    onLabelRowTab: snapshot.labelNavigation ? onLabelRowTab : undefined,
    teamNames: snapshot.teamNames,
    videoList: snapshot.videoSources,
    audioSelections: snapshot.audioSelections,
    setSelectedTimelineIdList: onSelectionChange,
    deleteTimelineDatas: (ids: string[]): void =>
      send({ type: 'delete-items', documentId: snapshot.documentId, ids }),
    updateMemo: (id: string, memo: string): void =>
      send({ type: 'update-memo', id, memo }),
    updateTimelineRange: (
      id: string,
      startTime: number,
      endTime: number,
    ): void => send({ type: 'update-range', id, startTime, endTime }),
    updateTimelineItem: onUpdateItem,
    onStripContents: (ids: string[]): void =>
      send({ type: 'strip-contents', documentId: snapshot.documentId, ids }),
    bulkUpdateTimelineItems: onBulkUpdateItems,
    splitTimelineItem: (id: string, time: number): void =>
      send({ type: 'split-item', id, time }),
    mergeTimelineItems: (ids: string[]): void =>
      send({ type: 'merge-items', ids }),
    duplicateTimelineItem: (id: string): string | null => {
      send({ type: 'duplicate-item', id });
      return null;
    },
    addTimelineData: (
      actionName: string,
      startTime: number,
      endTime: number,
      _memo: string,
      _actionType?: string,
      _actionResult?: string,
      _labels?: Array<{ name: string; group: string }>,
      color = '#607d8b',
    ): void =>
      send({ type: 'create-item', actionName, startTime, endTime, color }),
    addTimelineRow: (name?: string, color?: string): void =>
      send({ type: 'add-row', name, color }),
    updateTimelineRow: onUpdateRow,
    moveTimelineRow: (sourceId: string, targetId: string): void =>
      send({ type: 'move-row', sourceId, targetId }),
    sortTimelineRows: onSortRows,
    deleteTimelineRows: (ids: string[]): void =>
      send({ type: 'delete-rows', ids }),
    pasteTimelineItemsToRow: (
      items: TimelineData[],
      targetRowId: string,
    ): string[] => {
      send({ type: 'paste-items', items, targetRowId });
      return [];
    },
    performUndo: (): void => send({ type: 'undo' }),
    performRedo: (): void => send({ type: 'redo' }),
    handleCurrentTime: (
      _event: React.SyntheticEvent | Event,
      value: number | number[],
      mode?: VideoSeekMode,
    ): void => onSeek(Array.isArray(value) ? value[0] : value, mode),
    onSeekRelative: (seconds: number): void =>
      send({ type: 'seek-relative', seconds }),
    onReviewInstances: (items: TimelineData[]): void =>
      send({
        type: 'review-instances',
        documentId: snapshot.documentId,
        ids: items.map((item) => item.id),
      }),
    onAddToPlaylist: (items: TimelineData[]): void =>
      send({
        type: 'add-to-playlist',
        documentId: snapshot.documentId,
        ids: items.map((item) => item.id),
      }),
  };
};

export const useTimelineWindowController = (): ReturnType<
  typeof useTimelineWindowControllerState
> => useTimelineWindowControllerState();

export type TimelineWindowController = NonNullable<
  ReturnType<typeof useTimelineWindowController>
>;
