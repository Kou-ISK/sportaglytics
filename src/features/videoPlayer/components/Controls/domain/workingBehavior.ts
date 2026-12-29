import {
  validDuration,
  validWorkingBehavior,
  type CodeBehavior,
} from '../../../../../types/settings/workingBehavior';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import { projectNativeRecordingButton } from './nativeRecordingButton';
import { recordingPolicy } from './recordingGuards';

type Setting = CodeBehavior | { before: boolean };
export function originalBehavior(
  layout: CodeWindowLayout,
  button: CodeWindowButton,
  choices?: ReadonlyMap<number, unknown>,
): Setting | undefined {
  const draft = layout.nativeDraft,
    o = button.nativeOrigin;
  if (
    !draft ||
    draft.isReadOnly !== false ||
    !o ||
    button.type !== 'native' ||
    !button.name.trim() ||
    draft.archiveProfile?.payload !== 'raw' ||
    draft.archiveProfile.documentVersion !== '1.0.1' ||
    draft.archiveProfile.issues.some((i) => i !== 'field' && i !== 'envelope') ||
    draft.omittedLinkFields.length ||
    draft.omittedScriptFields.some((k) => k !== 'script_regular_expression') ||
    layout.buttons.some(
      (b) =>
        b.type === 'native' &&
        (!b.nativeOrigin ||
          b.nativeOrigin.role === 'unsupported' ||
          b.nativeOrigin.scriptRegularExpression !== false ||
          b.scriptSource ||
          b.nativeOrigin.actionTypeRaw !== 0),
    )
  )
    return;
  // Only permit endpoints of ordinary, individually editable edges. In a
  // standalone document the caller must attest the complete original instead.
  const adjacent = draft.links.filter(
    (l) => l.from === o.ref || l.to === o.ref,
  );
  if (
    draft.links.length &&
    (!adjacent.length || adjacent.some((l) => !choices?.has(l.ref)))
  )
    return;
  const base = projectNativeRecordingButton(
    button,
    new Set(),
    draft.omittedButtonFields.includes('m_hotkey'),
    draft,
  );
  if (typeof base === 'string') return;
  if (o.role === 'label') {
    if (
      typeof o.applyLabelBeforeDeactivations === 'boolean' &&
      adjacent.some((l) => l.to === o.ref)
    )
      return { before: o.applyLabelBeforeDeactivations };
    return;
  }
  if (
    o.role !== 'code' ||
    !validDuration(base.leadTimeSeconds) ||
    (base.lagTimeSeconds !== undefined &&
      !validDuration(base.lagTimeSeconds)) ||
    [
      o.blockLabels,
      o.blockLabelsUnlessLastDown,
      o.blockDeactivateAll,
      o.populateTimeline,
    ].includes('unreadable')
  )
    return;
  const policy = recordingPolicy(o);
  return {
    labels: policy.labelGate ?? 'allow',
    protect: !!policy.blockDeactivateAll,
    populate: o.populateTimeline === true,
    lead: base.leadTimeSeconds,
    lag: base.lagTimeSeconds ?? null,
    extend: base.extendOnRepeat === true,
  };
}

// Runtime-only copy. No value here authorizes a new role, archive or edge.
// Never persist this projection or use it to verify the source.
export function projectBehavior(
  layout: CodeWindowLayout,
  choices?: ReadonlyMap<number, unknown>,
) {
  if (!layout.buttons.some((b) => b.nativeOrigin && b.workingBehavior))
    return layout;
  const buttons = layout.buttons.map((b) => {
    const w = b.workingBehavior,
      o = b.nativeOrigin;
    if (!w || !o) return b;
    if (
      !validWorkingBehavior({ ...b }) ||
      !originalBehavior(layout, b, choices)
    )
      throw Error('unsupported-working-behavior');
    if ('before' in w)
      return {
        ...b,
        nativeOrigin: { ...o, applyLabelBeforeDeactivations: w.before },
      };
    if (!('lead' in w)) throw Error('missing-working-timing');
    return {
      ...b,
      nativeOrigin: {
        ...o,
        blockLabels: w.labels === 'blocked',
        blockLabelsUnlessLastDown: w.labels === 'last',
        blockDeactivateAll: w.protect,
        populateTimeline: w.populate,
        sourceTiming: {
          customLeadEnabled: true,
          customLeadSeconds: w.lead,
          lagEnabled: w.lag !== null,
          lagSeconds: w.lag ?? 0,
          lagReactive: w.extend,
        },
      },
    };
  });
  return { ...layout, buttons };
}
