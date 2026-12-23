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
