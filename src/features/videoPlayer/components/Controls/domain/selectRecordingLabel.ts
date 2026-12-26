import type { ActiveRecordingSession } from '../hooks/useActiveRecordings';
import type { LabelSelectionsMap } from '../hooks/useLabelSelections';

// A button press (direct or linked) replaces the current option of a group.
// Ungrouped values have no common slot. Neither kind is an ADD LABEL WITH ID.
export function selectRecordingLabel(
  keys: Iterable<string>,
  group: string | undefined,
  name: string,
  update: (change: (prev: LabelSelectionsMap) => LabelSelectionsMap) => void,
  setSessions: (
    change: (
      prev: Record<string, ActiveRecordingSession>,
    ) => Record<string, ActiveRecordingSession>,
  ) => void,
) {
  if (group === undefined) {
    setSessions((prev) => {
      const next = { ...prev };
      for (const key of keys) {
        const session = prev[key];
        if (!session || session.ungroupedLabels?.includes(name)) continue;
        next[key] = {
          ...session,
          ungroupedLabels: [...(session.ungroupedLabels ?? []), name],
        };
      }
      return next;
    });
    return;
  }
  update((prev) => {
    const next = { ...prev };
    for (const key of keys) next[key] = { ...next[key], [group]: name };
    return next;
  });
}
