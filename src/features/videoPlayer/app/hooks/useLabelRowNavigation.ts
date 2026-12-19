import { useCallback, useMemo, useState } from 'react';
import type { LabelNavigation, LabelRows, LabelStep } from '../../../../types/ipc/labelNavigation';
import type { TimelineData, TimelineRow } from '../../../../types/timeline/core';

interface Params {
  session?: string;
  getDocumentId: () => string;
  canEditTimeline: () => boolean;
  rows: TimelineRow[];
  timeline: TimelineData[];
  currentTime: number;
  selectedIds: string[];
  select: (ids: string[]) => void;
  seek: (time: number) => void;
}

// The owner resolves names from row IDs on every document change. A name
// shared by several rows cannot safely identify which instances to label.
export function labelCandidates(rows: TimelineRow[], timeline: TimelineData[], ids: string[]): TimelineData[] {
  const requested = new Set(ids);
  const rank = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    if (requested.has(row.id)) rank.set(row.name, index);
  }
  if (requested.size !== ids.length || rows.filter(r => requested.has(r.id)).length !== ids.length)
    return [];
  if (rank.size !== ids.length || rows.filter(r => rank.has(r.name)).length !== ids.length) return [];
  const candidates = timeline.filter(t => rank.has(t.actionName));
  const seen = new Set(candidates.map(t => t.id));
  if (seen.size !== candidates.length || timeline.filter(t => seen.has(t.id)).length !== candidates.length)
    return [];
  return candidates.sort((a, b) => a.startTime - b.startTime ||
    rank.get(a.actionName)! - rank.get(b.actionName)!);
}

type Route = LabelRows & { token: string; itemId?: string };

export function useLabelRowNavigation(params: Params): {
  navigation?: LabelNavigation;
  pick: (request?: LabelRows) => void;
  step: (command: LabelStep) => void;
} {
  const { getDocumentId, rows, timeline, selectedIds } = params;
  const documentId = getDocumentId();
  const session = useMemo(() => params.session && crypto.randomUUID(), [params.session, documentId]);
  const [route, setRoute] = useState<Route>();
  const pick = useCallback((request?: LabelRows) => {
    setRoute(request?.rowIds.length && request.session === session
      ? { ...request, token: crypto.randomUUID() } : undefined);
  }, [session]);
  const rowIds = route?.session === session ? route?.rowIds : undefined;
  const ordered = useMemo(() => rowIds
    ? labelCandidates(rows, timeline, rowIds) : [], [rows, timeline, rowIds]);
  const navigation = useMemo<LabelNavigation | undefined>(() => {
    if (!session) return;
    if (!route || !ordered.length) return { session };
    const { itemId, token } = route;
    const position = itemId ? ordered.findIndex(t => t.id === itemId) + 1 : 0;
    if (itemId ? (!position || selectedIds.length !== 1 || selectedIds[0] !== itemId) : selectedIds.length)
      return { session };
    return { session, cursor: { token, total: ordered.length, position, itemId } };
  }, [ordered, route, selectedIds, session]);

  const step = (command: LabelStep) => {
    const cursor = navigation?.cursor;
    if (!route || !cursor || command.token !== cursor.token || documentId !== getDocumentId() ||
        !params.canEditTimeline() || !Number.isFinite(params.currentTime)) return;
    const { direction } = command;
    const index = cursor.position ? cursor.position - 1 + direction
      : direction === 1 ? ordered.findIndex(t => t.startTime >= params.currentTime)
      : ordered.findLastIndex(t => t.startTime <= params.currentTime);
    const item = ordered[index];
    if (!item) return;
    setRoute({ ...route, token: crypto.randomUUID(), itemId: item.id });
    params.select([item.id]);
    params.seek(item.startTime);
  };
  return { navigation, pick, step };
}
