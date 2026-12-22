import type { TimelineData } from '../../../types/timeline/core';

// Read the current owner document at commit time. Preserve manual Live
// Notes and notes already on the surviving interval after a merge.
export function appendRecordingNote(
  items: TimelineData[],
  id: string,
  row: string,
  text: string,
): TimelineData[] | undefined {
  const found = items.filter((item) => item.id === id);
  if (found.length !== 1 || found[0].actionName !== row || !text.trim()) return;
  const [target] = found;
  const memo = target.memo ? target.memo + '\n\n' + text : text;
  return items.map((item) => (item === target ? { ...item, memo } : item));
}
