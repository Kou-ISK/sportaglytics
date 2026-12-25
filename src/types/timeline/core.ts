import type { SCLabel } from './sportscode';
import type { TimelineProvenance } from './provenance';

export interface TimelineData {
  id: string;
  actionName: string;
  startTime: number;
  endTime: number;
  memo: string;
  reviewFlags?: string[];
  labels?: SCLabel[];
  color?: string;
  provenance?: TimelineProvenance;
}

export type NewTimelineData = Omit<TimelineData, 'id'>;

/** タイムラインの行。色と表示順はインスタンスではなく行が所有する。 */
export interface TimelineRow {
  id: string;
  name: string;
  color: string;
}

export type TimelineRowSortCriterion = 'color' | 'name' | 'instanceCount';
export type TimelineRowSortDirection = 'asc' | 'desc';

export interface TimelineRowSortSpec {
  criterion: TimelineRowSortCriterion;
  direction?: TimelineRowSortDirection;
}

export interface TimelineDocument {
  version: 2;
  rows: TimelineRow[];
  instances: TimelineData[];
}
