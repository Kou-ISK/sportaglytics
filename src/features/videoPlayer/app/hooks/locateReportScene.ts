import type { TimelineWindowCommand } from '../../../../types/ipc/timelineWindow';
import type { TimelineData } from '../../../../types/timeline/core';
import type { VideoSeekMode } from '../../../../types/video/seek';

type Owner = {
  timelineEditable: boolean;
  canEditTimeline: () => boolean;
  getDocumentId: () => string;
  frontTimelineName?: string;
  isPlaying: boolean;
  reportPlaybackBusy?: boolean;
  angleSync?: object;
  liveCapture?: object;
  timeline: readonly TimelineData[];
  onLabelRows?: () => void;
  onSelectionRequest: (
    documentId: string,
    requestId: string,
    ids: string[],
  ) => void;
  onSeek: (time: number, mode?: VideoSeekMode) => void;
};

export const canLocate = (owner: Owner, name: string): boolean =>
  owner.timelineEditable &&
  owner.canEditTimeline() &&
  name === (owner.frontTimelineName ?? '') &&
  !owner.isPlaying &&
  !owner.reportPlaybackBusy &&
  !owner.angleSync &&
  !owner.liveCapture;

/** A Report cannot identify a seek position or write a timeline. Re-read
 * the sole original instance from the subscribed, active owner. */
export function locateReportScene(
  owner: Owner,
  command: Extract<TimelineWindowCommand, { action: 'locate' }>,
  version: number,
): void {
  if (
    version !== command.syncVersion ||
    command.documentId !== owner.getDocumentId() ||
    !canLocate(owner, command.source)
  )
    return;
  const found = owner.timeline.filter((item) => item.id === command.ids[0]);
  if (found.length !== 1 || !Number.isFinite(found[0].startTime)) return;
  owner.onLabelRows?.();
  owner.onSelectionRequest(command.documentId, crypto.randomUUID(), [
    found[0].id,
  ]);
  owner.onSeek(found[0].startTime);
}
