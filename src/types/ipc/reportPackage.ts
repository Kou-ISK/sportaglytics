import type { MediaTimeline } from '../../shared/media/mediaTimeline';
import type { TimelineDocument } from '../timeline/core';

export interface ReportPackage {
  /** Opaque per-picker key. Never a path or an authority to edit the package. */
  selectionKey?: string;
  title: string;
  teams: string[];
  angles: ReportAngle[];
  timelines: { name: string; document: TimelineDocument }[];
}

export interface ReportAngle extends MediaTimeline {
  name: string;
}

export interface ReportPick {
  selectionKey: string;
  timeline: number;
  ids: string[];
}
export type ReportDelivery = 'sent' | 'cancelled' | 'unavailable';
