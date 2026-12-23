import type { TimelineDocument } from '../timeline/core';

export interface ReportPackage {
  title: string;
  teams: string[];
  movie: string | null;
  timelines: { name: string; document: TimelineDocument }[];
}
