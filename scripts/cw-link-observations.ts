// Local audit only. Never return archive strings, arbitrary field values,
// references, path names, scripts or hotkeys. Never imported by the app.
import type { CodeWindowLayout } from '../src/types/settings/coreTypes';
import { inspectNativeLinks } from '../src/shared/codeWindowScript/nativeLinkEvidence';

type Table = Map<string, number>;
function increment(table: Table, key: string): void {
  table.set(key, (table.get(key) ?? 0) + 1);
}
function summarize(table: Table): Record<string, number> {
  return Object.fromEntries([...table].sort(([a], [b]) => a.localeCompare(b)));
}
function kind(value: number): string {
  return value === 0 || value === 1 || value === 2 ? String(value) : 'other';
}

export function linkObservations(
  layout: CodeWindowLayout,
  blocked: ReadonlySet<string>,
  dependent: ReadonlySet<string>,
) {
  const { rows } = inspectNativeLinks(layout);
  const profile = layout.nativeDraft?.archiveProfile;
  const document = profile?.documentVersion;
  const directions = new Map<string, number>();
  const pairs = new Map<string, Set<string>>();
  const endpoints = new Map<
    number,
    { incoming: Set<string>; outgoing: Set<string>; adjacent: Set<number> }
  >();
  const endpoint = (ref: number) => {
    const known = endpoints.get(ref);
    if (known) return known;
    const entry = {
      incoming: new Set<string>(),
      outgoing: new Set<string>(),
      adjacent: new Set<number>(),
    };
    endpoints.set(ref, entry);
    return entry;
  };
  const invalid = new Set<number>();
  let badEdges = 0,
    repeatedEdges = 0;
  for (const { link, from, to, issues } of rows) {
    if (issues.length || !from?.nativeOrigin || !to?.nativeOrigin) {
      invalid.add(link.from);
      invalid.add(link.to);
      badEdges++;
      continue;
    }
    const raw = kind(link.kind);
    const a = endpoint(link.from),
      b = endpoint(link.to);
    a.outgoing.add(raw);
    b.incoming.add(raw);
    a.adjacent.add(link.to);
    b.adjacent.add(link.from);
    const key = link.from + ':' + link.to;
    const values = pairs.get(key) ?? new Set<string>();
    // Group all other values for export, but compare distinct values internally.
    const exact = String(link.kind);
    if (values.has(exact)) repeatedEdges++;
    values.add(exact);
    pairs.set(key, values);
    const before = to.nativeOrigin.applyLabelBeforeDeactivations;
    const stage =
      to.nativeOrigin.role !== 'label'
        ? '-'
        : before === true
          ? 'before'
          : before === false
            ? 'off'
            : 'absent';
    increment(
      directions,
      [raw, from.nativeOrigin.role, to.nativeOrigin.role, stage].join('/'),
    );
  }
  const components = new Map<string, number>();
  const byRef = new Map<number, string>();
  const signature = (kinds: Set<string>) => [...kinds].sort().join('+') || '-';
  for (const ref of endpoints.keys()) {
    if (byRef.has(ref)) continue;
    const group = new Set([ref]);
    const kinds = new Set<string>();
    let invalidGroup = false;
    for (const node of group) {
      const info = endpoint(node);
      for (const n of info.adjacent) group.add(n);
      for (const v of info.outgoing) kinds.add(v);
      invalidGroup ||= invalid.has(node);
    }
    const description = invalidGroup ? 'incomplete' : signature(kinds);
    for (const node of group) byRef.set(node, description);
    increment(components, description);
  }
  const assignments = new Map<string, number>(),
    states = new Map<string, number>();
  for (const b of layout.buttons) {
    if (!blocked.has(b.id) && !dependent.has(b.id)) continue;
    const ref = b.nativeOrigin?.ref;
    const entry = ref === undefined ? undefined : endpoints.get(ref);
    const detail =
      !entry || ref === undefined || invalid.has(ref)
        ? 'unresolved'
        : [
            b.nativeOrigin?.role,
            signature(entry.incoming),
            signature(entry.outgoing),
            byRef.get(ref),
          ].join('/');
    if (blocked.has(b.id)) increment(assignments, detail);
    if (dependent.has(b.id)) increment(states, detail);
  }
  return {
    document: !profile
      ? 'noProfile'
      : document === '1.0.1'
        ? '1.0.1'
        : document === null
          ? 'unreadable'
          : document === undefined
            ? 'absent'
            : 'other',
    envelope: profile?.envelope ?? 'absent',
    payload: profile?.payload ?? 'absent',
    profileIssues: profile?.issues.length ?? 0,
    edgeShapes: profile?.shapes.filter((s) => s.role === 'edge').length ?? 0,
    badEdges,
    repeatedEdges,
    multipleKindsOnPair: [...pairs.values()].filter((v) => v.size > 1).length,
    directions: summarize(directions),
    components: summarize(components),
    assignments: summarize(assignments),
    dependentSources: summarize(states),
  };
}
