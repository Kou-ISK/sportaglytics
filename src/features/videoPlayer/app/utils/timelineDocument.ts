import {
  readTimelineCollection,
  withActiveDocument,
  type TimelineCollection,
} from '../../../../shared/timeline/timelineCollection';
import type {
  TimelineData,
  TimelineDocument,
  TimelineRow,
} from '../../../../types/timeline/core';
import { normalizeTimelineData } from '../../../../utils/scTimelineConverter';
import { deriveTimelineRows, isTimelineRow } from '../../shared/timelineRows';
import { validateTimelineDocumentData } from '../../../../shared/timeline/timelineValidation';

export interface ParsedTimelineDocument {
  timeline: TimelineData[];
  rows: TimelineRow[];
  snapshot: string;
  collection?: TimelineCollection;
}

export const serializeTimelineDocument = (
  timeline: TimelineData[],
  rows: TimelineRow[],
  collection?: TimelineCollection,
): string => {
  const document: TimelineDocument = { version: 2, rows, instances: timeline };
  return JSON.stringify(
    collection ? withActiveDocument(collection, document) : document,
  );
};

export const parseTimelineDocument = (text: string): ParsedTimelineDocument => {
  const data: unknown = JSON.parse(text);
  const collection = readTimelineCollection(data);
  const raw = collection
    ? collection.timelines.find((entry) => entry.name === collection.active)!
        .document
    : data;
  validateTimelineDocumentData(raw);
  const rawDocument =
    typeof raw === 'object' && raw !== null
      ? (raw as Record<string, unknown>)
      : null;
  const rawInstances = Array.isArray(raw)
    ? raw
    : Array.isArray(rawDocument?.instances)
      ? rawDocument.instances
      : [];
  const timeline = rawInstances.map((item) =>
    normalizeTimelineData(item, Array.isArray(raw) ? 'legacy' : 'preserve'),
  );
  const rows = Array.isArray(rawDocument?.rows)
    ? rawDocument.rows.filter(isTimelineRow)
    : deriveTimelineRows(timeline);

  return {
    timeline,
    rows,
    snapshot: serializeTimelineDocument(timeline, rows, collection),
    ...(collection ? { collection } : {}),
  };
};
