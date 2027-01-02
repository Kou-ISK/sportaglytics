import { validNamedResults, type NamedResult } from './namedCounts';
import type { TimelineCollection } from './timelineCollection';
import type { TimelineData } from '../../types/timeline/core';

// An OPEN/FROM query can read only a summary of the timelines that the
// current player has loaded. Media angles and other Report tabs do not
// participate. No paths, per-scene metadata or writable IDs cross here.
export interface OpenReport {
  names: string[];
  rows: [string, number][];
  total: number;
  named?: NamedResult[];
}
export function summarizeOpen(
  name: string | undefined,
  timeline: readonly TimelineData[],
  collection?: TimelineCollection,
): OpenReport | undefined {
  if (collection && (name !== collection.active ||
      !collection.timelines.some(t => t.name === name))) return;
  const names = collection ? collection.timelines.map(t => t.name) : name ? [name] : [];
  if (new Set(names).size !== names.length || names.length > 256) return;
  let total = 0;
  const rows = new Map<string, number>();
  function append(items: readonly TimelineData[]) {
    const ids = new Set<string>();
    for (const item of items) {
      if (!item.id || ids.has(item.id) || typeof item.actionName !== 'string') return false;
      ids.add(item.id);
      rows.set(item.actionName, (rows.get(item.actionName) ?? 0) + 1);
      total++;
    }
    return true;
  }
  // The collection snapshot of the front timeline can lag an edit.
  if (!append(timeline)) return;
  for (const entry of collection?.timelines ?? []) {
    if (entry.name !== name && !append(entry.document.instances)) return;
  }
  return { names, total, rows: [...rows] };
}

export function validOpenReport(value: unknown): value is OpenReport {
  if (!value || typeof value !== 'object') return false;
  const { names, rows, total, named } = value as OpenReport;
  if (!Array.isArray(names) || names.length > 256 ||
    names.some(n => typeof n !== 'string' || !n.trim()) ||
    new Set(names).size !== names.length || !Number.isSafeInteger(total) ||
    total < 0 || !Array.isArray(rows)) return false;
  const seen = new Set<string>();
  let sum = 0;
  for (const entry of rows) {
    if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'string' ||
      seen.has(entry[0]) || !Number.isSafeInteger(entry[1]) || entry[1] <= 0) return false;
    seen.add(entry[0]);
    sum += entry[1];
  }
  return sum === total && (named === undefined || validNamedResults(named, names, new Map(rows)));
}
