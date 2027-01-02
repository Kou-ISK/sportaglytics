import { nativeCanvas } from '../../../../../types/settings/workingCanvas';
import {projectBehavior} from './workingBehavior';
import { executionSource, hasLegacyRecordingOmissions, literalRecordingProgram } from './nativeProgram';
import type { PushRoute } from './nativePush';
import type { Direct } from './nativeLinks/direct';
import { exclusiveObservers } from './exclusiveObservers';
import { linkedLabel } from './linkedLabel';
import {
  inspectNativeLinks,
  type NativeLinkEvidence,
} from '../../../../../shared/codeWindowScript/nativeLinkEvidence';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import {
  isNativeButtonOrigin,
  type NativeDraft,
} from '../../../../../types/settings/nativeDraft';
import {
  nativeShortcutIssue,
  projectNativeRecordingButton,
} from './nativeRecordingButton';
import { resolveScriptedLayout } from './scriptedLayout';

type Link = NativeDraft['links'][number];
type Effect = 'activate' | 'deactivate' | 'exclusive';
/** Decoder output only. Neither an archive integer nor a JSON annotation
 * constitutes evidence. Reopening needs a new classification of that edge. */
export type ClassifiedEdge = {
  // The caller must bind its interpretation to the observed record, not
  // to an integer that could be reused in a different document.
  // Separate evidence for the delivery scope, never inferred from a label endpoint.
  target?: 'source-label';
  edgeRef: number;
  edgeKind: number;
  fromKind: number;
  toKind: number;
  from: number;
  to: number;
  source: 'code' | 'action-toggle' | 'label';
  effect: Effect;
};

export type RecordingRoute =
  | PushRoute
  | { source: 'code'; effect: 'activate-label'; sourceOnly: true;
      targetId: string; additionalTargetIds: readonly string[] }
  | {
      source: 'code' | 'action-toggle';
      effect: 'activate' | 'deactivate';
      targetId: string;
    }
  | { source: 'code'; effect: 'exclusive'; peers: readonly string[] }
  | { source: 'label'; effect: 'exclusive'; targetId: string }
  | { source: 'code' | 'label'; effect: 'activate-label'; targetId: string };
type Projection = ReturnType<typeof resolveScriptedLayout> & {
  recordingRoutes?: ReadonlyMap<string, RecordingRoute>;
};

// A Toggle is a control, never a row. Validate the key separately from
// recording timing. No timer, script, fallback key or raw kind is inherited.
function endpoint(button: CodeWindowButton, source: ClassifiedEdge['source'], draft: NativeDraft) {
  const toggle = source === 'action-toggle';
  const origin = button.nativeOrigin;
  if (
    !isNativeButtonOrigin(origin) ||
    button.type !== 'native' ||
    button.hotkey ||
    button.copiedRecordingKey ||
    button.copiedShortcutEvent ||
    executionSource(button, draft) !== undefined ||
    !button.id.trim() ||
    !button.name.trim() ||
    origin.role !== (toggle ? 'unsupported' : source) ||
    (source === 'label' &&
      ((origin.secondaryName !== '' && !origin.secondaryName?.trim()) ||
        origin.sourceTiming !== undefined)) ||
    (toggle && origin.sourceTiming !== undefined)
  )
    return;
  // A classified control may borrow only the validated key of its source.
  if (toggle) {
    if (nativeShortcutIssue(origin, false)) return;
    return {
      ...button,
      type: 'action' as const,
      recordingMode: undefined,
      extendOnRepeat: undefined,
      leadTimeSeconds: undefined,
      lagTimeSeconds: undefined,
    };
  }
  const projected = projectNativeRecordingButton(button, new Set(), false, draft);
  if (typeof projected === 'string' || projected.recordingMode) return;
  return { ...projected, nativeOrigin: origin };
}

/** Group before validating. An unreadable, unclassified or mixed edge
 * disqualifies the entire component, including apparently isolated pairs. */
function components(rows: NativeLinkEvidence[]): NativeLinkEvidence[][] {
  const touching = new Map<number, NativeLinkEvidence[]>();
  for (const row of rows) {
    for (const ref of [row.link.from, row.link.to]) {
      const list = touching.get(ref) ?? [];
      list.push(row);
      touching.set(ref, list);
    }
  }
  const groups: NativeLinkEvidence[][] = [];
  const seen = new Set<NativeLinkEvidence>();
  for (const row of rows) {
    if (seen.has(row)) continue;
    const group: NativeLinkEvidence[] = [];
    const pending = [row.link.from];
    while (pending.length) {
      const ref = pending.pop()!;
      const adjacent = touching.get(ref);
      if (!adjacent) continue;
      touching.delete(ref);
      for (const next of adjacent) {
        if (seen.has(next)) continue;
        seen.add(next);
        group.push(next);
        pending.push(next.link.from, next.link.to);
      }
    }
    groups.push(group);
  }
  return groups;
}

function resolveComponent(
  rows: NativeLinkEvidence[],
  meanings: ReadonlyMap<Link, ClassifiedEdge>,
  ambiguous: ReadonlySet<string>,
  draft: NativeDraft,
) {
  const buttons = new Map<string, CodeWindowButton>();
  const routes = new Map<string, RecordingRoute>();
  const pairs = new Set<string>();
  // Only independently classified Label fans. No inferred reverse edge,
  // numeric lookup, chains or mixed effect ordering.
  const codeLabels = rows.length <= 32 && rows.every(({link}) => {
    const op = meanings.get(link);
    return op?.source === 'code' && op.effect === 'activate' &&
      op.target === 'source-label' && link.from === rows[0].link.from;
  });
  const slots = new Set<string>();
  const targets: string[] = [];
  const labelFan = rows.every(({ link }) => {
    const op = meanings.get(link);
    return (
      op?.source === 'label' &&
      op.effect === 'activate' &&
      link.to === rows[0].link.to
    );
  });
  for (const { link, from, to, issues } of rows) {
    const op = meanings.get(link);
    if (
      !op || (op.target !== undefined && !codeLabels) ||
      issues.length ||
      !from ||
      !to ||
      ambiguous.has(from.id) ||
      ambiguous.has(to.id) ||
      op.edgeRef !== link.ref ||
      op.edgeKind !== link.kind ||
      op.fromKind !== from.nativeOrigin?.kind ||
      op.toKind !== to.nativeOrigin?.kind ||
      op.from !== link.from ||
      op.to !== link.to ||
      !['code', 'action-toggle', 'label'].includes(op.source) ||
      !['activate', 'deactivate', 'exclusive'].includes(op.effect)
    )
      return;
    const a = buttons.get(from.id) ?? endpoint(from, op.source, draft);
    const b = buttons.get(to.id) ?? endpoint(to, (labelFan || codeLabels) ? 'label' : 'code', draft);
    if (!a || !b) return;
    buttons.set(a.id, a);
    buttons.set(b.id, b);
    if (codeLabels) {
      const label = linkedLabel(b);
      if (!label || a.type !== 'action' || a.id === b.id) return;
      const slot = label.group ? 'group:' + label.group : 'value:' + label.name;
      if (slots.has(slot)) return;
      slots.add(slot);
      targets.push(b.id);
      continue;
    }
    if (labelFan) {
      if (
        !linkedLabel(a) ||
        !linkedLabel(b) ||
        routes.has(a.id) ||
        (a.name === b.name && (a.name !== '' || a.labelValue === b.labelValue))
      )
        return;
      routes.set(a.id, {
        source: 'label',
        effect: 'activate-label',
        targetId: b.id,
      });
      continue;
    }
    if (op.effect !== 'exclusive') {
      if (
        rows.length !== 1 ||
        op.source === 'label' ||
        (op.source === 'code' && a.name === b.name)
      )
        return;
      routes.set(a.id, {
        source: op.source,
        effect: op.effect,
        targetId: b.id,
      });
      return { buttons, routes };
    }
    if (op.source === 'label') {
      if (rows.length !== 1 || !a.name.trim()) return;
      routes.set(a.id, {
        source: 'label',
        effect: 'exclusive',
        targetId: b.id,
      });
      return { buttons, routes };
    }
    if (op.source !== 'code') return;
    const key =
      Math.min(link.from, link.to) + ':' + Math.max(link.from, link.to);
    if (pairs.has(key)) return;
    pairs.add(key);
  }
  if (codeLabels) {
    const start = rows[0]?.from;
    const [targetId, ...additionalTargetIds] = targets;
    if (!start || !targetId) return;
    routes.set(start.id, {
      source: 'code', effect: 'activate-label', sourceOnly: true, targetId, additionalTargetIds,
    });
    return { buttons, routes };
  }
  if (labelFan) return { buttons, routes };
  // No transitive inference: A-B plus B-C is not proof of A-C.
  const ids = [...buttons.keys()];
  if (
    pairs.size !== (ids.length * (ids.length - 1)) / 2 ||
    new Set([...buttons.values()].map((b) => b.name)).size !== ids.length
  )
    return;
  for (const id of ids)
    routes.set(id, {
      source: 'code',
      effect: 'exclusive',
      peers: ids.filter((other) => other !== id),
    });
  return { buttons, routes };
}

/** Resolve scripts with all linked operands still blocked. Only then expose
 * independently classified recording components to click/key routing.
 * No published archive generation has a verified discriminator yet. */
export function resolveRecordingLayout(
  layout: CodeWindowLayout | null,
  active: readonly string[] = [],
  classified?: ReadonlyMap<Link, ClassifiedEdge>,
  activeCodeGuards?: readonly { buttonId: string; guard: string }[],
  periodLabels?: readonly import('../../../../../types/ipc/codingPanelWindow').PeriodReading[],
  verifiedObserver: boolean | Direct = false,
  displayOnly?: Direct,
  sessions?: import('./observedLabel').LabelSessions,
): Projection {
  let projectedLayout=layout;
  const restricted = layout?.buttons.filter(b=>b.nativeOrigin&&b.workingBehavior)??[];
  if(layout && restricted.length && !layout.nativeDraft?.links.length && verifiedObserver===true) {
    try { projectedLayout=projectBehavior(layout); }
    catch { /* Keep the affected controls blocked below. */ }
  }
  const proof = typeof verifiedObserver === 'boolean'
    ? verifiedObserver : exclusiveObservers(layout, verifiedObserver);
  const visuals = displayOnly ? exclusiveObservers(layout, displayOnly) || undefined : undefined;
  // The verified document can have an independently authored tail. Bind
  // its original observers, filters, series and state expressions to the
  // same namespace as bindDirect. The tail validator excludes scripts,
  // identifiers, duplicate rows and every crossing edge. Never strip an
  // unverified tail to make an incomplete archive look executable.
  const standalone = proof === true && layout?.nativeDraft?.links.length === 0;
  const mixed = projectedLayout?.workingCanvasBaseHeight !== undefined &&
    !classified && (standalone || typeof proof !== 'boolean' || visuals)
    ? nativeCanvas(projectedLayout) : undefined;
  const locals = mixed && layout ? layout.buttons.slice(mixed.buttons.length) : [];
  const localIds = new Set(locals.map(b => b.id));
  const { pushRoutes, ...projection } = resolveScriptedLayout(
    mixed ?? projectedLayout,
    true,
    mixed ? active.filter(id => !localIds.has(id)) : active,
    activeCodeGuards,
    undefined,
    periodLabels,
    proof,
    visuals,
    sessions,
  );
  if (mixed && projection.layout && layout) {
    // Only plain Code/Label controls are permitted here. Their existing
    // explicit links stay in the working canvas, never in a native plan.
    projection.layout = { ...layout, buttons: [...projection.layout.buttons, ...locals] };
  }
  if(restricted.length&&projectedLayout===layout){
    // Only presentDirect can unlock a linked button after the full graph
    // check. An unverified copy must not fall back to the original timing.
    const unavailable=new Set(projection.unavailable);
    const issues=new Map(projection.nativeIssues);
    for(const b of restricted){
      unavailable.add(b.id);
      issues.set(b.id,'作業用の記録設定を照合できません。原本を開くか設定を戻してください。');
    }
    projection.unavailable=unavailable;
    projection.nativeIssues=issues;
  }
  // Scripted PUSH and independently classified edges share one runtime.
  // The script binder excludes every native and local link endpoint.
  const original: Projection = pushRoutes
    ? { ...projection, recordingRoutes: pushRoutes }
    : projection;
  const draft = layout?.nativeDraft;
  if (
    !layout ||
    !original.layout ||
    !draft ||
    !classified?.size ||
    !literalRecordingProgram(layout) ||
    hasLegacyRecordingOmissions(layout) ||
    draft.omittedWindowFields.length
  )
    return original;
  const rows = inspectNativeLinks(layout).rows;
  const ambiguous = new Set<string>();
  const seen = new Set<string>();
  for (const button of layout.buttons) {
    if (seen.has(button.id)) ambiguous.add(button.id);
    seen.add(button.id);
  }
  for (const link of layout.buttonLinks ?? []) {
    ambiguous.add(link.fromButtonId);
    ambiguous.add(link.toButtonId);
  }
  const recordingRoutes = new Map<string, RecordingRoute>(pushRoutes);
  const replacements = new Map<string, CodeWindowButton>();
  for (const rowsInGroup of components(rows)) {
    const group = resolveComponent(rowsInGroup, classified, ambiguous, draft);
    if (!group) continue;
    for (const [id, button] of group.buttons) replacements.set(id, button);
    for (const [id, route] of group.routes) recordingRoutes.set(id, route);
  }
  if (!recordingRoutes.size) return original;
  const unavailable = new Set(original.unavailable);
  const nativeIssues = new Map(original.nativeIssues);
  for (const id of replacements.keys()) {
    unavailable.delete(id);
    nativeIssues.delete(id);
  }
  return {
    ...original,
    unavailable,
    nativeIssues,
    recordingRoutes,
    layout: {
      ...original.layout,
      buttons: original.layout.buttons.map(
        (button) => replacements.get(button.id) ?? button,
      ),
    },
  };
}
