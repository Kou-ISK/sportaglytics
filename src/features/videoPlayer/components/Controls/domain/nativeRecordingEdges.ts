import { inspectNativeLinks } from '../../../../../shared/codeWindowScript/nativeLinkEvidence';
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
  edgeRef: number;
  edgeKind: number;
  fromKind: number;
  toKind: number;
  from: number;
  to: number;
  source: 'code' | 'action-toggle';
  effect: Effect;
};

export type RecordingRoute = {
  source: ClassifiedEdge['source'];
  targetId: string;
  effect: Effect;
};
type Projection = ReturnType<typeof resolveScriptedLayout> & {
  recordingRoutes?: ReadonlyMap<string, RecordingRoute>;
};

// A Toggle is a control, never a row. Validate the key separately from
// recording timing. No timer, script, fallback key or raw kind is inherited.
function endpoint(button: CodeWindowButton, toggle: boolean) {
  const origin = button.nativeOrigin;
  if (
    !isNativeButtonOrigin(origin) ||
    button.type !== 'native' ||
    button.hotkey ||
    button.copiedRecordingKey ||
    button.copiedShortcutEvent ||
    button.scriptSource !== undefined ||
    !button.id.trim() ||
    !button.name.trim() ||
    origin.role !== (toggle ? 'unsupported' : 'code') ||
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
  const projected = projectNativeRecordingButton(button, new Set(), false);
  if (typeof projected === 'string' || projected.recordingMode) return;
  return { ...projected, nativeOrigin: origin };
}

/** Resolve scripts with all linked operands still blocked. Only then expose
 * isolated, independently classified recording edges to click/key routing.
 * No published archive generation has a verified discriminator yet. */
export function resolveRecordingLayout(
  layout: CodeWindowLayout | null,
  active: readonly string[] = [],
  classified?: ReadonlyMap<Link, ClassifiedEdge>,
  activeCodeGuards?: readonly { buttonId: string; guard: string }[],
): Projection {
  const original = resolveScriptedLayout(layout, true, active, activeCodeGuards);
  const draft = layout?.nativeDraft;
  if (
    !layout ||
    !original.layout ||
    !draft ||
    !classified?.size ||
    draft.omittedLinkFields.length ||
    draft.omittedScriptFields.length ||
    draft.omittedButtonFields.length ||
    draft.omittedWindowFields.length
  )
    return original;
  const rows = inspectNativeLinks(layout).rows;
  const degree = new Map<number, number>();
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
  for (const { link } of rows) {
    for (const ref of [link.from, link.to])
      degree.set(ref, (degree.get(ref) ?? 0) + 1);
  }
  const recordingRoutes = new Map<string, RecordingRoute>();
  const replacements = new Map<string, CodeWindowButton>();
  for (const { link, from, to, issues } of rows) {
    const operation = classified.get(link);
    if (
      !operation ||
      issues.length ||
      !from ||
      !to ||
      degree.get(link.from) !== 1 ||
      degree.get(link.to) !== 1 ||
      ambiguous.has(from.id) ||
      ambiguous.has(to.id) ||
      operation.edgeRef !== link.ref ||
      operation.edgeKind !== link.kind ||
      operation.fromKind !== from.nativeOrigin?.kind ||
      operation.toKind !== to.nativeOrigin?.kind ||
      operation.from !== link.from ||
      operation.to !== link.to ||
      (operation.source !== 'code' && operation.source !== 'action-toggle') ||
      (operation.effect !== 'activate' &&
        operation.effect !== 'deactivate' &&
        operation.effect !== 'exclusive')
    )
      continue;
    const control = operation.source === 'action-toggle';
    if (
      (control && operation.effect === 'exclusive') ||
      (!control && from.name === to.name)
    )
      continue;
    const a = endpoint(from, control);
    const b = endpoint(to, false);
    if (!a || !b) continue;
    replacements.set(a.id, a);
    replacements.set(b.id, b);
    recordingRoutes.set(a.id, {
      source: operation.source,
      effect: operation.effect,
      targetId: b.id,
    });
    if (operation.effect === 'exclusive')
      recordingRoutes.set(b.id, {
        source: 'code',
        effect: 'exclusive',
        targetId: a.id,
      });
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
