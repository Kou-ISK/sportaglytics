import { isWithinPackageJsonSizeLimit } from '../../../../shared/packageJsonLimits';
import {
  scopedTimelineInstanceId,
  withActiveDocument,
  type TimelineCollection,
} from '../../../../shared/timeline/timelineCollection';
import { ensureTimelineRows } from '../../shared/timelineRows';
import { validateTimelineDocumentData } from '../../../../shared/timeline/timelineValidation';
import type {
  TimelineData,
  TimelineRow,
} from '../../../../types/timeline/core';
import type { SCTimelineFile } from '../../../../types/timeline/sportscode';
import {
  exportToCSV,
  exportToJSON,
  importFromJSON,
} from '../../../../utils/timelineExport';
import {
  convertFromSCTimeline,
  convertToSCTimeline,
} from '../../../../utils/scTimelineConverter';

export type TimelineExportFormat = 'json' | 'csv' | 'sctimeline';

interface TimelineFileFilter {
  name: string;
  extensions: string[];
}

export interface TimelineExportPlan {
  content: string;
  defaultFileName: string;
  filters: TimelineFileFilter[];
  formatLabel: string;
}

interface TimelineImportResult {
  timeline: TimelineData[];
  message: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null;
};

const hasSctimelineRows = (value: unknown): value is SCTimelineFile => {
  if (!isRecord(value)) {
    return false;
  }

  const timeline = value.timeline;
  return isRecord(timeline) && Array.isArray(timeline.rows);
};

export const buildTimelineExportPlan = (
  format: string,
  timeline: TimelineData[],
  rows: readonly TimelineRow[] = [],
): TimelineExportPlan | null => {
  switch (format) {
    case 'json':
      return {
        content: exportToJSON(timeline),
        defaultFileName: 'timeline.json',
        filters: [{ name: 'JSON形式', extensions: ['json'] }],
        formatLabel: 'JSON形式',
      };
    case 'csv':
      return {
        content: exportToCSV(timeline),
        defaultFileName: 'timeline.csv',
        filters: [{ name: 'CSV形式', extensions: ['csv'] }],
        formatLabel: 'CSV形式',
      };
    case 'sctimeline':
      return {
        content: JSON.stringify(
          convertToSCTimeline(timeline, '', rows),
          null,
          2,
        ),
        defaultFileName: 'timeline.SCTimeline',
        filters: [{ name: 'SCTimeline（JSON）', extensions: ['SCTimeline'] }],
        formatLabel: 'SCTimeline（JSON）',
      };
    default:
      return null;
  }
};

export const parseTimelineImportContent = (
  content: string,
): TimelineImportResult => {
  const parsed: unknown = JSON.parse(content);
  if (!hasSctimelineRows(parsed)) {
    const timeline = importFromJSON(content);
    return {
      timeline,
      message: `タイムラインをインポートしました（${timeline.length}件）`,
    };
  }
  // The menu also accepts older exchange documents without row metadata.
  // Keep that path, but validate every clip before replacing the selection.
  for (const row of parsed.timeline.rows) {
    if (
      !row ||
      typeof row.name !== 'string' ||
      !row.name.trim() ||
      !Array.isArray(row.instances) ||
      row.instances.some(
        (clip) =>
          !clip || (clip.labels !== undefined && !Array.isArray(clip.labels)),
      )
    ) {
      throw new Error('SCTimeline の場面またはラベル一覧が不正です。');
    }
  }
  const timeline = convertFromSCTimeline(parsed);
  if (!timeline.length) {
    throw new Error(
      '場面のない SCTimeline は新規プロジェクトから開いてください。',
    );
  }
  validateTimelineDocumentData(timeline);
  return {
    timeline,
    message: `SCTimeline形式のタイムラインをインポートしました（${timeline.length}件）`,
  };
};

// Unlike first open, a replacement must never re-key an existing sibling:
// playlists may already refer to its clips. Keep already-exported IDs stable.
export function prepareTimelineReplacement(
  timeline: TimelineData[],
  rows: TimelineRow[],
  collection?: TimelineCollection,
  current: readonly TimelineData[] = [],
): TimelineData[] {
  const activeIds = new Set(current.map((clip) => clip.id));
  const occupied = new Set<string>();
  if (collection) {
    for (const entry of collection.timelines) {
      if (entry.name === collection.active) continue;
      for (const clip of entry.document.instances) occupied.add(clip.id);
    }
  }
  const instances = collection
    ? timeline.map((clip) => {
        // Initial multi-document open scopes BOTH sides of a collision.
        // Reimporting the original must not detach existing playlist refs.
        const conflict = occupied.has(clip.id);
        if (!conflict && activeIds.has(clip.id)) return clip;
        const id = scopedTimelineInstanceId(collection.active, clip.id);
        if (!conflict && !activeIds.has(id)) return clip;
        if (occupied.has(id))
          throw new Error('別のタイムラインと場面IDが重複しています。');
        return { ...clip, id };
      })
    : timeline;
  const document = {
    version: 2 as const,
    rows: ensureTimelineRows(rows, instances),
    instances,
  };
  validateTimelineDocumentData(document);
  const saved = collection
    ? withActiveDocument(collection, document)
    : document;
  if (!isWithinPackageJsonSizeLimit(JSON.stringify(saved)))
    throw new Error(
      '取り込み後のタイムラインが保存できるサイズを超えています。',
    );
  return instances;
}
