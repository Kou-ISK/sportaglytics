import type { MediaTimeline } from '../../shared/media/mediaTimeline';
import type { TimelineDocument } from '../timeline/core';

export interface ReportPackage {
  /** Opaque per-picker key. Never a path or an authority to edit the package. */
  selectionKey?: string;
  /** Main confirms continuous-clock eligibility. No paths or offsets in requests. */
  sequence?: 'native' | 'synchronized';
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
  /** Ordered indices in this Main-owned selection. Optional for two angles, required for 3+. */
  angleIndices?: number[];
  /** Expand the complete camera set into ordered, independently playable items. */
  asSequence?: true;
  asParallel?: true;
}
export type ReportDelivery = 'sent' | 'cancelled' | 'unavailable';
