import type { NativeButtonOrigin } from '../../../../../types/settings/nativeDraft';
import type { ActiveRecordingSession } from '../hooks/useActiveRecordings';

export type RecordingPolicy = Pick<
  ActiveRecordingSession,
  'blockDeactivateAll' | 'labelGate'
>;

export function recordingPolicy(origin?: NativeButtonOrigin): RecordingPolicy {
  if (origin?.role !== 'code') return {};
  // A malformed guard cannot confer permission. Missing flags on older
  // documents retain the pre-existing unrestricted behavior.
  return {
    blockDeactivateAll: Boolean(origin.blockDeactivateAll),
    labelGate:
      origin.blockLabels || origin.blockLabelsUnlessLastDown === 'unreadable'
        ? 'blocked'
        : origin.blockLabelsUnlessLastDown
          ? 'last'
          : undefined,
  };
}

export function startSession(
  previous: Record<string, ActiveRecordingSession>,
  name: string,
  session: ActiveRecordingSession,
): Record<string, ActiveRecordingSession> {
  const next = { ...previous, [name]: session };
  for (const [key, prior] of Object.entries(previous)) {
    if (prior.labelGate === 'last' && key !== name)
      next[key] = { ...prior, labelGate: 'blocked' };
  }
  return next;
}
