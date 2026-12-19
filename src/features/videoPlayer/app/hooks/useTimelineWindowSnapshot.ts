import type { LabelRows } from '../../../../types/ipc/labelNavigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { TimelineWindowSyncPayload } from '../../../../types/ipc/timelineWindow';
import { createTimelineSyncAdmission } from '../../../../shared/timelineSyncAdmission';
import {
  sendTimelineWindowCommand,
  subscribeTimelineWindowClock,
  subscribeTimelineWindowSync,
} from '../gateways/timelineWindowGateway';

const CONFIRMATION_TIMEOUT_MS = 5000;
interface PendingSelection {
  documentId: string;
  requestId: string;
  ids: string[];
  labelSession?: string;
  tab?: { direction: 1 | -1; header: Element };
}
interface TimelineWindowSnapshot {
  snapshot: TimelineWindowSyncPayload | null;
  select: (ids: string[], labelRows?: LabelRows) => void;
  onLabelRowTab: (direction: 1 | -1) => boolean;
  previewTime: (time: number) => void;
}

/** Keep only selection optimistic; a matching committed receipt ends the intent. */
export const useTimelineWindowSnapshot = (): TimelineWindowSnapshot => {
  const [snapshot, setSnapshot] = useState<TimelineWindowSyncPayload | null>(
    null,
  );
  const canonical = useRef<TimelineWindowSyncPayload | null>(null);
  const pending = useRef<PendingSelection | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearPending = useCallback((): void => {
    pending.current = null;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => {
    const admission = createTimelineSyncAdmission();
    const unsubscribe = subscribeTimelineWindowSync((incoming) => {
      if (!admission.accept(incoming)) return;
      canonical.current = incoming;
      const intent = pending.current;
      if (
        intent &&
        (intent.documentId !== incoming.documentId ||
          intent.requestId === incoming.selectionRequestId)
      ) {
        clearPending();
        const tab = intent.tab;
        const navigation = incoming.labelNavigation;
        const cursor = navigation?.cursor;
        if (
          tab &&
          intent.documentId === incoming.documentId &&
          intent.labelSession === navigation?.session &&
          cursor?.position === 0 &&
          !incoming.selectedIds.length &&
          document.hasFocus() &&
          document.activeElement === tab.header &&
          !document.querySelector(
            'dialog[open], [aria-modal="true"], [role="menu"]',
          )
        ) {
          sendTimelineWindowCommand({
            type: 'label-step',
            token: cursor.token,
            direction: tab.direction,
          });
        }
      } else if (
        intent &&
        intent.labelSession !== incoming.labelNavigation?.session
      ) {
        delete intent.tab;
        delete intent.labelSession;
      }
      setSnapshot(
        pending.current
          ? { ...incoming, selectedIds: pending.current.ids }
          : incoming,
      );
    });
    const unsubscribeClock = subscribeTimelineWindowClock((clock) => {
      if (canonical.current)
        canonical.current = { ...canonical.current, ...clock };
      setSnapshot((current) => (current ? { ...current, ...clock } : current));
    });
    sendTimelineWindowCommand({ type: 'request-sync' });
    return () => {
      clearPending();
      unsubscribeClock();
      unsubscribe();
      canonical.current = null;
    };
  }, [clearPending]);
  const documentId = snapshot?.documentId;
  const select = useCallback(
    (ids: string[], labelRows?: LabelRows): void => {
      if (!documentId || canonical.current?.documentId !== documentId) return;
      clearPending();
      const intent: PendingSelection = {
        documentId,
        requestId: crypto.randomUUID(),
        ids,
        labelSession: labelRows?.rowIds.length ? labelRows.session : undefined,
      };
      pending.current = intent;
      setSnapshot((current) =>
        current?.documentId === documentId
          ? { ...current, selectedIds: ids }
          : current,
      );
      timer.current = setTimeout(() => {
        if (pending.current !== intent) return;
        clearPending();
        setSnapshot(canonical.current);
        // An uncertain selection is never replayed (nor is a delete operation).
        sendTimelineWindowCommand({ type: 'request-sync' });
      }, CONFIRMATION_TIMEOUT_MS);
      try {
        sendTimelineWindowCommand({
          type: 'selection-change',
          documentId, requestId: intent.requestId, ids,
          ...(labelRows && { labelRows }),
        });
      } catch (error) {
        clearPending();
        setSnapshot(canonical.current);
        throw error;
      }
    },
    [clearPending, documentId],
  );
  // The panel and the detached timeline receive independent owner updates.
  // Never send the previous row set's token while a new selection is in flight.
  const onLabelRowTab = useCallback(
    (direction: 1 | -1): boolean => {
      const owner = canonical.current;
      if (!owner || owner.documentId !== documentId || !owner.labelNavigation)
        return false;
      const intent = pending.current;
      if (intent) {
        const header = document.activeElement;
        if (!header || intent.labelSession !== owner.labelNavigation.session)
          return false;
        intent.tab ??= { direction, header };
        return true;
      }
      const cursor = owner.labelNavigation.cursor;
      if (!cursor) return false;
      sendTimelineWindowCommand({
        type: 'label-step',
        token: cursor.token,
        direction,
      });
      return true;
    },
    [documentId],
  );
  const previewTime = useCallback((time: number): void => {
    setSnapshot((current) =>
      current
        ? { ...current, currentTime: time, updatedAt: Date.now() }
        : current,
    );
  }, []);
  return { snapshot, select, onLabelRowTab, previewTime };
};
