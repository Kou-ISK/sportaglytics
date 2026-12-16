import type { TimelineDocument } from '../../types/timeline/core';

export interface SportscodeXmlSource {
  path: string;
  text: string;
  sha256: string;
  /** Sibling choices from the missing-media package picker only. */
  availableTimelines?: string[];
  format?: 'legacy-tlcodes' | 'native-sctimeline';
}

export interface DirectXmlTimeline {
  revision: string;
  document: TimelineDocument;
  sessionStart: string | null;
}

export interface SportscodeBundleSelection {
  xmlRevision?: string;
  workingPackagePath?: string;
  name: string;
  videoPath: string;
  videoDisplayName: string;
  xml: SportscodeXmlSource | null;
  native?: NativeSportscodeSelection;
}

export interface NativeSportscodeSelection {
  source: string;
  fingerprint: string;
  timelineName: string;
  rows: number;
  clips: number;
  mutedAngleNames?: string[];
  sourceAudioMuted?: true;
  availableTimelines?: string[];
}

export interface NativeSportscodeImportRequest {
  source: string;
  expectedFingerprint: string;
  timelineName?: string;
  acceptOriginalAudio?: boolean;
  retainTimelines?: string[];
  directory: string;
  packageName: string;
}

export interface SportscodeImportRequest {
  retainTimelines?: string[];
  xmlPath: string;
  xmlSha256: string;
  videoPath: string;
  directory: string;
  packageName: string;
  offsetSeconds: number;
  legacyTimelineDurationSeconds?: number;
  document: TimelineDocument;
  sessionStart: string | null;
  warnings: string[];
}
