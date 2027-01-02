import { workingGraph } from './workingGraph';
// Pure event planning for structurally checked link profiles. No I/O.
import { exclusiveLabels, type OwnLabels } from './exclusiveLabels';
import { compileEffects, delay } from './program';

import { resolveScriptedLayout } from '../scriptedLayout';
import { bindNativeStoredData } from '../nativeStoredData';
import { projectNativeRecordingButton } from '../nativeRecordingButton';
import {
  resolveArchivedShortcut,
  type RecordingChord,
} from '../../../../../../types/settings/archivedRecordingShortcut';
import {
  compileNativeCodeTitle,
  evaluateCodeWindowTextProgram,
  opaquePaletteColor,
} from '../../../../../../shared/codeWindowScript/textProgram';
import { stateIndex } from '../../../../../../shared/codeWindowScript/stateReferences';
import { inspectNativeLinks } from '../../../../../../shared/codeWindowScript/nativeLinkEvidence';
import type {
  CodeWindowLayout,
  CodeWindowButton,
} from '../../../../../../types/settings/coreTypes';

export type Edge = {
  from: string;
  to: string;
  kind: 'exclusive' | 'on' | 'off' | 'scope' | 'mutual-label' | 'release-label';
};
type Control = {
  display?: Pick<
    import('../../../../../../shared/codeWindowScript/buttonPresentation').ButtonPresentation,
    'output' | 'outputColor' | 'titleColor'
  >;
  kind: 'code' | 'label' | 'bridge';
  name: string;
  group?: string;
  before?: boolean;
  lead?: number;
  lag?: number;
  extend?: boolean;
  color?: string;
  block?: boolean;
  lastOnly?: boolean;
  release?: number;
  layer?: 'front' | 'back';
  opacity?: number;
};
export type Row = {
  blocked?: boolean;
  id: string;
  name: string;
  start: number;
  end?: number;
  timer?: { deadline: number; lag: number; extend: boolean };
  labels: { group: string; value: string }[];
  color?: string;
};
type Outcome = { ok: true; rows: Row[] } | { ok: false; warning: string };
type Resolver = (ids: string[]) => (id: string) => Control | undefined;
const chordKey = (c: RecordingChord) =>
  JSON.stringify([c.code, c.key, c.shiftKey, c.ctrlKey, c.altKey, c.metaKey]);

// Resolve an entire event before mutating the preview. No recursion through
// stop effects, implicit transitive exclusion, or opposite direction edge.
export function ledger(
  edges: Edge[],
  resolve: Resolver,
  keys: Map<string, string | null>,
  initial?: { rows: Row[]; deadlines: Map<string, number> },
  validateEdit = false,
) {
  const graph = new Map<string, Edge[]>();
  const peers = new Map<string, Set<string>>();
  const exclude = (a: string, b: string) => {
    const set = peers.get(a) ?? new Set<string>();
    set.add(b);
    peers.set(a, set);
  };
  const allowed = new Map<string, Set<string>>();
  const muted = new Set<string>();
  for (const e of edges) {
    if (e.kind === 'scope') {
      const codes = allowed.get(e.to) ?? new Set<string>();
      codes.add(e.from);
      allowed.set(e.to, codes);
      continue;
    }
    if (e.kind === 'mutual-label') {
      muted.add(e.from);
      muted.add(e.to);
      continue;
    }

    if (e.kind === 'exclusive') {
      exclude(e.from, e.to);
      exclude(e.to, e.from);
      continue;
    }
    const list = graph.get(e.from) ?? [];
    list.push(e);
    graph.set(e.from, list);
  }
  let rows: Row[] = structuredClone(initial?.rows ?? []);
  const deadlines = new Map<string, number>(initial?.deadlines);
  let last = -1;
  const active = () => rows.filter((r) => r.end === undefined);
  function advance(time: number): Outcome {
    if (!Number.isFinite(time) || time < 0 || time < last)
      return { ok: false, warning: 'clock' };
    for (const r of active())
      if (r.timer && time >= r.timer.deadline) r.end = r.timer.deadline;
    for (const [k, end] of deadlines) if (time >= end) deadlines.delete(k);
    last = time;
    return { ok: true, rows: structuredClone(rows) };
  }
  function press(id: string, time: number): Outcome {
    const fail = (warning: string): Outcome => ({ ok: false, warning });
    if (!advance(time).ok) return fail('clock');
    const current = active(),
      running = new Set(current.map((r) => r.id));
    const get = resolve([...running]);
    const triggered = new Map<string, number>();
    const start = new Map<string, Control>(),
      stop = new Set<string>(),
      labels = new Map<string, Control>();
    const timer = current.find((r) => r.id === id)?.timer;
    if (timer) {
      if (timer.extend)
        timer.deadline = Math.max(timer.deadline, time + timer.lag);
      return { ok: true, rows: structuredClone(rows) };
    }
    if (running.has(id)) stop.add(id);
    else {
      const releases = new Set<string>();
      const done = new Set<string>(),
        path = new Set<string>();
      const walk = (key: string): string | undefined => {
        if (path.has(key) || path.size >= 64) return 'cycle-or-depth';
        if (done.has(key) || running.has(key)) return;
        const c = get(key);
        if (c?.kind === 'bridge' && c.release) {
          if (deadlines.has(key)) return 'pending-release';
          triggered.set(key, time + c.release);
        }
        if (!c) return 'unsupported-control-or-script';
        if (c.kind === 'code') {
          start.set(key, c);
          for (const other of peers.get(key) ?? []) stop.add(other);
        } else if (c.kind === 'label') labels.set(key, c);
        path.add(key);
        for (const e of graph.get(key) ?? []) {
          if (e.kind === 'release-label') releases.add(e.to);
          else if (e.kind === 'off') stop.add(e.to);
          else {
            const issue = walk(e.to);
            if (issue) return issue;
          }
        }
        path.delete(key);
        done.add(key);
      };
      const issue = walk(id);
      if (issue) return fail(issue);
      // Labels are momentary events in this family. Closing an idle label
      // neither emits a label nor removes one from any existing instance.
      if (
        [...releases].some(
          (k) => labels.has(k) || running.has(k) || deadlines.has(k),
        )
      )
        return fail('ambiguous-label-release');
      // A command to keep an already-active target and stop it in the
      // same event cannot be resolved by changing traversal order.
      if (
        [...graph.entries()].some(
          ([src, out]) =>
            done.has(src) && out.some((e) => e.kind === 'on' && stop.has(e.to)),
        )
      )
        return fail('contradictory-targets');
      if ([...start.keys()].some((k) => stop.has(k)))
        return fail('contradictory-targets');
    }
    const next = structuredClone(rows);
    const apply = (before: boolean): boolean => {
      const open = next.filter((r) => r.end === undefined);
      // During editing there may be no open rows. Detect contradictory
      // values in either phase before saving an unusable transition.
      const groups = new Map<string, string>();
      for (const [labelId, label] of labels) {
        if (muted.has(labelId)) continue;
        const scope = allowed.get(labelId);
        if (label.before !== before) continue;
        if (validateEdit && label.group) {
          const previous = groups.get(label.group);
          if (previous !== undefined && previous !== label.name) return false;
          groups.set(label.group, label.name);
        }
        for (const r of open) {
          if (scope && !scope.has(r.id)) continue;
          const target = get(r.id);
          if (!target) return false;
          if (
            r.blocked ||
            target.block ||
            (target.lastOnly && r !== open.at(-1))
          )
            continue;
          const group = label.group ?? '';
          if (
            group &&
            r.labels.some((l) => l.group === group && l.value !== label.name)
          )
            return false;
          if (
            !r.labels.some((l) => l.group === group && l.value === label.name)
          )
            r.labels.push({ group, value: label.name });
        }
      }
      return true;
    };
    if (!apply(true)) return fail('label-before');
    for (const r of next)
      if (r.end === undefined && stop.has(r.id)) r.end = time;
    for (const [key, c] of start)
      next.push({
        id: key,
        name: c.name,
        start: Math.max(0, time - (c.lead ?? 0)),
        labels: [],
        color: c.color,
        timer: c.lag
          ? { lag: c.lag, deadline: time + c.lag, extend: !!c.extend }
          : undefined,
      });
    if (!apply(false)) return fail('label-after');
    for (const [k, end] of triggered) deadlines.set(k, end);
    rows = next;
    last = time;
    return { ok: true, rows: structuredClone(rows) };
  }
  function key(c: RecordingChord, time: number): Outcome {
    const id = keys.get(chordKey(c));
    return id
      ? press(id, time)
      : { ok: false, warning: 'unmapped-or-ambiguous' };
  }
  return {
    press,
    key,
    advance,
    pending: () => new Map(deadlines),
    snapshot: () => structuredClone(rows),
  };
}

// Evaluate only paired conditional titles with verified identifiers. The
// stored background under a bitmap is a SECOND hypothesis, never a render fact.
function guardedTitle(
  layout: CodeWindowLayout,
  b: CodeWindowButton,
  active: string[],
  available: ReadonlySet<string>,
  linked: Set<number>,
) {
  if (!b.scriptSource || b.nativeOrigin?.role !== 'code') return;
  const program = compileNativeCodeTitle(b.scriptSource);
  if (!program.ok) return;
  const swatches = new Set<string>();
  for (const s of program.value)
    if (s.kind === 'rename' && s.pairedColor && 'id' in s.pairedColor.fill)
      swatches.add(s.pairedColor.fill.id);
  if (!swatches.size) return;
  const stored = bindNativeStoredData(
    layout,
    (x) => linked.has(x.nativeOrigin!.ref),
    new Set(active),
    () => undefined,
  );
  const index = stateIndex(layout.buttons);
  const values = layout.buttons.map((x) => {
    const o = x.nativeOrigin!,
      a = o.appearance,
      name = x.name,
      identifier = x.scriptIdentifier;
    const fill =
      identifier &&
      swatches.has(identifier) &&
      index.id.get(identifier) === x &&
      !x.scriptSource?.trim() &&
      a &&
      (a.opacity ?? 1) === 1 &&
      opaquePaletteColor(a.fill)
        ? a.fill
        : undefined;
    return {
      name,
      identifier,
      native: true,
      storedName: stored?.(x) ? (true as const) : undefined,
      paletteFill: fill,
      recording:
        o.role === 'code' && available.has(x.id)
          ? active.includes(x.id)
          : undefined,
    };
  });
  const result = evaluateCodeWindowTextProgram(
    program.value,
    values,
    b.name,
    true,
    {},
  );
  if (
    result.ok &&
    !result.value.inactiveState &&
    result.value.rename?.trim() &&
    result.value.color
  )
    return result.value;
}

function resolver(
  layout: CodeWindowLayout,
  linked: Set<number>,
  effects: ReturnType<typeof compileEffects>,
  bridges: Map<string, number>,
  rejected: Set<string>,
  ownLabels: OwnLabels,
): Resolver {
  const draft = layout.nativeDraft!;
  // The graph owns the links. Reuse the product's timing, name and script
  // checks on a fresh projection; never serialize the projection.
  const shadow = { ...layout, nativeDraft: { ...draft, links: [] } };
  const original = new Map(layout.buttons.map((b) => [b.id, b]));
  return (active) => {
    const p = resolveScriptedLayout(shadow, true, active);
    const byId = new Map(p.layout?.buttons.map((b) => [b.id, b]));
    const available = new Set(
      [...byId.keys()].filter((k) => !p.unavailable.has(k)),
    );
    const down = new Set(active);
    // A parsed program need not produce a valid result in this snapshot.
    // In particular, an unresolved source is not a known STATE of zero.
    const resolved = new Map<string, Control | undefined>();
    const pending = new Set<string>();
    function lookup(id: string): Control | undefined {
      if (resolved.has(id)) return resolved.get(id);
      if (pending.has(id) || pending.size >= 32) return;
      pending.add(id);
      const value = resolve(id);
      pending.delete(id);
      resolved.set(id, value);
      return value;
    }
    function resolve(id: string): Control | undefined {
      if (rejected.has(id)) return;
      const raw = original.get(id),
        o = raw?.nativeOrigin;
      const release = bridges.get(id);
      if (raw && release) return { kind: 'bridge', name: raw.name, release };
      if (!raw || !o || p.pushRoutes?.has(id) || o.actionTypeRaw !== 0) return;
      let b = byId.get(id);
      if (!b) return;
      let color: string | undefined;
      const custom = effects.programs.has(id);
      const effectsNow = custom
        ? effects.read(id, down, (k) => lookup(k)?.kind === 'code')
        : undefined;
      const display = effectsNow && {
        output: effectsNow.output,
        outputColor: effectsNow.outputColor,
        titleColor: effectsNow.titleColor,
      };
      if (custom) {
        if (!effectsNow) return;
        const base = effects.bases.get(id)!;
        b = { ...base };
        if (effectsNow.name) {
          if (b.type === 'label') b.labelValue = effectsNow.name;
          else b.name = effectsNow.name;
        }
        if (effectsNow.group && b.type === 'label') b.name = effectsNow.group;
        color = effectsNow.color;
      } else if (ownLabels.has(id)) {
        const base = projectNativeRecordingButton(raw, new Set(), false, draft);
        if (typeof base === 'string') return;
        b = base;
      } else if (raw.scriptSource?.trim() || !available.has(id)) {
        // Do not drop standalone effects such as ADD LABEL when routing
        // a linked button. Only accept the narrow paired-title program.
        const title = guardedTitle(layout, raw, active, available, linked);
        if (!title?.rename) return;
        const base = projectNativeRecordingButton(raw, new Set(), false, draft);
        if (typeof base === 'string') return;
        b = { ...base, name: title.rename };
        color = title.color;
      }
      if (
        o.role === 'code' &&
        b.type === 'action' &&
        (!b.recordingMode || b.recordingMode === 'single-click') &&
        b.name.trim()
      )
        return {
          kind: 'code',
          name: b.name,
          color,
          display,
          layer: effectsNow?.layer,
          opacity: effectsNow?.opacity,
          lead: b.leadTimeSeconds,
          lag:
            b.recordingMode === 'single-click' ? b.lagTimeSeconds : undefined,
          extend: b.extendOnRepeat,
          block: o.blockLabels === true,
          lastOnly: o.blockLabelsUnlessLastDown === true,
        };
      if (
        o.role === 'label' &&
        b.type === 'label' &&
        b.labelValue?.trim() &&
        typeof o.applyLabelBeforeDeactivations === 'boolean'
      )
        return {
          kind: 'label',
          name: b.labelValue,
          group: b.name,
          color,
          display,
          layer: effectsNow?.layer,
          opacity: effectsNow?.opacity,
          before: o.applyLabelBeforeDeactivations,
        };
    }
    return lookup;
  };
}

export function inspectedSession(layout: CodeWindowLayout) {
  const { rows, blockedRefs } = inspectNativeLinks(layout);
  const effects = compileEffects(layout, blockedRefs);
  const bridges = new Map<string, number>();
  for (const b of layout.buttons) {
    const n = delay(b);
    if (!n) continue;
    const incoming = rows.filter((r) => r.to === b),
      outgoing = rows.filter((r) => r.from === b);
    if (
      incoming.length &&
      outgoing.length &&
      incoming.every(
        (r) => r.link.kind === 1 && r.from?.nativeOrigin?.role === 'label',
      ) &&
      outgoing.every(
        (r) => r.link.kind === 1 && r.to?.nativeOrigin?.role === 'code',
      )
    )
      bridges.set(b.id, n);
  }
  const grouped = layout.nativeDraft!.archiveProfile?.payload === 'zlib';
  const edges: Edge[] = [];
  const rejected = new Set<string>();
  for (const { link, from, to } of rows) {
    if (!from || !to) throw Error('missing');
    const a = from.nativeOrigin!,
      b = to.nativeOrigin!;
    if (
      (a.role === 'unsupported' && !bridges.has(from.id)) ||
      (b.role === 'unsupported' && !bridges.has(to.id))
    ) {
      // Unknown incoming edges cannot trigger themselves. Stop the initiator.
      rejected.add(from.id);
      continue;
    }
    edges.push({
      from: from.id,
      to: to.id,
      kind:
        grouped && b.role === 'label'
          ? link.kind === 2
            ? 'release-label'
            : a.role === 'code'
              ? 'scope'
              : 'mutual-label'
          : link.kind === 0
            ? 'exclusive'
            : link.kind === 1
              ? 'on'
              : 'off',
    });
  }
  // The public guide does not resolve a restricted label whose entire set
  // of target codes rejects labels. Do not execute even its downstream ONs.
  if (grouped) {
    const blocked = new Set(
      layout.buttons
        .filter((b) => b.nativeOrigin?.blockLabels === true)
        .map((b) => b.id),
    );
    const restricted = new Set<string>(),
      permitted = new Set<string>();
    for (const edge of edges)
      if (edge.kind === 'scope') {
        restricted.add(edge.to);
        if (!blocked.has(edge.from)) permitted.add(edge.to);
      }
    for (const label of restricted)
      if (!permitted.has(label)) rejected.add(label);
  }
  const keys = new Map<string, string | null>();
  const controls = layout.buttons.map((b) => {
    const event = b.nativeOrigin!.shortcut;
    const parsed = event && resolveArchivedShortcut(event);
    const chord = parsed && 'chord' in parsed ? parsed.chord : undefined;
    if (chord) {
      const k = chordKey(chord);
      keys.set(k, keys.has(k) ? null : b.id);
    }
    return {
      id: b.id,
      linked: blockedRefs.has(b.nativeOrigin!.ref),
      assigned: !!event,
      chord,
    };
  });
  const ownLabels: OwnLabels = exclusiveLabels(layout, edges) ?? new Map();
  const evaluate = resolver(
    layout,
    blockedRefs,
    effects,
    bridges,
    rejected,
    ownLabels,
  );
  // Small, document-local cache. Only ordered active IDs affect this read.
  const cache = new Map<string, ReturnType<Resolver>>();
  const get: Resolver = (ids) => {
    const key = JSON.stringify(ids);
    const previous = cache.get(key);
    if (previous) return previous;
    const lookup = evaluate(ids);
    if (cache.size >= 48) cache.delete(cache.keys().next().value!);
    cache.set(key, lookup);
    return lookup;
  };
  const graph = workingGraph(layout, rows, edges, () => get([]));
  const create = (initial?: Parameters<typeof ledger>[3], validateEdit = false) => {
    return ledger(
      graph.edges,
      (active) => {
        const lookup = get(active);
        return (id) => (rejected.has(id) ? undefined : lookup(id));
      },
      keys,
      initial,
      validateEdit,
    );
  };
  // Exercise the same cycle/depth and contradictory-effect checks as a
  // press. Never dispatch input or write an interval during validation.
  if (layout.workingLinks || layout.buttons.some(b=>b.workingBehavior)) {
    const incoming = new Map<string, string[]>();
    for (const e of graph.edges)
      if (e.kind === 'on') {
        const list = incoming.get(e.to) ?? [];
        list.push(e.from);
        incoming.set(e.to, list);
      }
    const touched = new Set(layout.workingLinks?.map((e) => e.ref));
    const roots = new Set(layout.buttons.filter(b=>b.workingBehavior).map(b=>b.id));
    for (const { link, from, to } of rows)
      if (touched.has(link.ref)) {
        roots.add(from!.id);
        roots.add(to!.id);
      }
    for (const id of roots)
      for (const parent of incoming.get(id) ?? []) roots.add(parent);
    // Bound work on untrusted documents; validation cannot become an
    // unbounded series of full graph walks on each render.
    if (roots.size * (graph.edges.length + controls.length) > 200000)
      throw Error('working-link-limit');
    for (const id of roots)
      if (!create(undefined, true).press(id, 0).ok) throw Error('conflicting-working-links');
  }
  return {
    controls,
    layout,
    get,
    bridges,
    ownLabels,
    programs: effects.programs,
    create,
    edges: graph.edges,
    workingChoices: graph.choices,
    rejected: rejected.size,
    blockedInitiator: (id: string) => rejected.has(id),
  };
}
