import { ulid } from 'ulid';
import type { TimelineRow } from '../../../types/timeline/core';
import { getDefaultTimelineRowColor } from './timelineRows';

export function populateRows(rows: TimelineRow[], names: string[]) {
  const seen = new Set(rows.map((r) => r.name.trim()));
  const added: TimelineRow[] = [];
  for (const name of names.map((n) => n.trim())) {
    if (!name || seen.has(name)) continue;
    seen.add(name);
    added.push({ id: ulid(), name, color: getDefaultTimelineRowColor(name) });
  }
  return added.length ? [...rows, ...added] : rows;
}
