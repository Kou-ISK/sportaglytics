import type { MediaTimeline } from '../../shared/media/mediaTimeline';
import type { TimelineDocument } from '../timeline/core';

export interface ReportPackage {
  title: string;
  teams: string[];
  angles: ReportAngle[];
  timelines: { name: string; document: TimelineDocument }[];
}

export interface ReportAngle extends MediaTimeline {
  name: string;
}
