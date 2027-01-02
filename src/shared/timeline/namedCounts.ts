import { intersectionMatch } from '../codeWindowScript/eventLabels';
import type { TimelineData } from '../../types/timeline/core';
import type { TimelineCollection } from './timelineCollection';

export interface NamedCount {
  timelines: string[];
  row: string;
  label?: string;
  pairs?: { group: string; name: string }[];
}

function title(v: unknown): v is string {
  return typeof v === 'string' && v.length <= 256 && v.trim() === v &&
    v.length !== 0 && !/[\x00-\x1f"\\]/.test(v);
}

export function validNamedCount(v: unknown): v is NamedCount {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const { timelines } = v as NamedCount;
  return Object.keys(v).every(k => ['timelines', 'row', 'label', 'pairs'].includes(k)) &&
    Array.isArray(timelines) && timelines.length >= 1 && timelines.length <= 16 &&
    [...timelines].every(title) && new Set(timelines).size === timelines.length &&
    validNamedSelection(v as NamedCount);
}

export function validNamedSelection({ row, label, pairs }: Omit<NamedCount,'timelines'>) {
  if (!title(row) || (label !== undefined && !title(label))) return false;
  if (pairs !== undefined) {
    if (label !== undefined || !Array.isArray(pairs) || pairs.length < 1 || pairs.length > 2)
      return false;
    for (const pair of pairs) {
      if (!pair || typeof pair !== 'object' || Array.isArray(pair) ||
          Object.keys(pair).some(k => k !== 'group' && k !== 'name') ||
          !title(pair.group) || !title(pair.name)) return false;
    }
    if (pairs.length === 2 && pairs[0].group === pairs[1].group) return false;
  }
  return true;
}

export function namedKey(q: NamedCount) {
  return JSON.stringify([q.timelines, q.row, q.label, q.pairs?.map(p => [p.group, p.name])]);
}

export function validNamedQueries(v: unknown): v is NamedCount[] {
  return Array.isArray(v) && v.length <= 32 && [...v].every(validNamedCount) &&
    new Set(v.map(namedKey)).size === v.length;
}

// Both the owner-only aggregate and the explicitly selected read-only
// package viewer count instances, never label occurrences.
export function matchesNamedLabels(
  item: TimelineData, { label, pairs }: Omit<NamedCount, 'timelines'>,
): boolean | undefined {
  if (!pairs) return label === undefined || !!item.labels?.some(l => l.name === label);
  if (pairs.length === 1)
    return !!item.labels?.some(l => l.group === pairs[0].group && l.name === pairs[0].name);
  return intersectionMatch(item.labels, pairs);
}

export type NamedResult = [NamedCount, number];

// Called only after summarizeOpen has checked names, ownership and per-timeline
// ID uniqueness. Return only requested aggregate counts to the subscribing view.
export function namedCounts(
  front: string | undefined, current: readonly TimelineData[],
  collection: TimelineCollection | undefined, queries: NamedCount[],
): NamedResult[] {
  if (!front || !validNamedQueries(queries)) return [];
  const sources = new Map<string, readonly TimelineData[]>();
  for (const t of collection?.timelines ?? []) sources.set(t.name, t.document.instances);
  sources.set(front, current);
  const results: NamedResult[] = [];
  const ambiguous = new Set<NamedResult>();
  const groups = new Map<string, Map<string, NamedResult[]>>();
  for (const query of queries) {
    if (!query.timelines.every(name => sources.has(name))) continue;
    const counter: NamedResult = [query, 0];
    results.push(counter);
    for (const name of query.timelines) {
      const byRow = groups.get(name) ?? new Map<string, NamedResult[]>();
      groups.set(name, byRow);
      const row = byRow.get(query.row) ?? [];
      row.push(counter);
      byRow.set(query.row, row);
    }
  }
  for (const [name, byRow] of groups) {
    for (const item of sources.get(name)!) {
      const targets = byRow.get(item.actionName);
      if (!targets) continue;
      for (const result of targets) {
        const match = matchesNamedLabels(item, result[0]);
        if (match === undefined) ambiguous.add(result);
        if (match) result[1]++;
      }
    }
  }
  return results.filter(r => !ambiguous.has(r));
}

export function validNamedResults(v: unknown, names: string[], rows: Map<string, number>) {
  if (!Array.isArray(v) || v.length > 32) return false;
  const keys = new Set<string>();
  for (const entry of v) {
    if (!Array.isArray(entry) || entry.length !== 2) return false;
    const [q, count] = entry;
    if (!validNamedCount(q) || !q.timelines.every(n => names.includes(n)) ||
        !Number.isSafeInteger(count) || count < 0 || count > (rows.get(q.row) ?? 0)) return false;
    const key = namedKey(q);
    if (keys.has(key)) return false;
    keys.add(key);
  }
  return true;
}
