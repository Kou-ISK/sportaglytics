import type { TimelineDocument } from '../../types/timeline/core';
import { validateTimelineDocumentData } from './timelineValidation';

export interface TimelineCollection {
  version: 3;
  active: string;
  timelines: { name: string; document: TimelineDocument }[];
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function readTimelineCollection(
  raw: unknown,
): TimelineCollection | undefined {
  if (!record(raw) || raw.version !== 3) return undefined;
  if (
    typeof raw.active !== 'string' ||
    !Array.isArray(raw.timelines) ||
    raw.timelines.length < 2 ||
    raw.timelines.length > 256
  )
    throw Error('タイムラインの一覧が不正です。');
  const names = new Set<string>();
  for (const entry of raw.timelines) {
    if (
      !record(entry) ||
      typeof entry.name !== 'string' ||
      !entry.name.trim() ||
      entry.name.length > 255 ||
      names.has(entry.name) ||
      !record(entry.document) ||
      entry.document.version !== 2
    )
      throw Error('タイムラインの名前または形式が不正です。');
    validateTimelineDocumentData(entry.document);
    names.add(entry.name);
  }
  if (!names.has(raw.active))
    throw Error('選択中のタイムラインが見つかりません。');
  return raw as unknown as TimelineCollection;
}

export function withActiveDocument(
  collection: TimelineCollection,
  document: TimelineDocument,
): TimelineCollection {
  return {
    ...collection,
    timelines: collection.timelines.map((entry) =>
      entry.name === collection.active ? { ...entry, document } : entry,
    ),
  };
}

export const timelineInstancePrefix = 'st-multi:';

export function scopedTimelineInstanceId(name: string, id: string) {
  return timelineInstancePrefix + JSON.stringify([name, id]);
}
