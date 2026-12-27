import {
  bindActivationLabels,
  type ActivationRules,
} from '../../../../../shared/codeWindowScript/activationLabel';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import type { ActiveRecordingSession } from '../hooks/useActiveRecordings';
import { applyActivationLabels } from './activationLabels';

// A choice can read verified switches, including their explicit off state.
// It cannot serve as the positive trigger or grant a switch a press.
// bindActivationLabels has proved alternatives disjoint within a write.
export function reserveObserver(
  rules: ActivationRules,
  reserved: Set<string>,
  isSwitch: (id: string) => boolean,
): boolean {
  const lines = new Map<string, number>();
  for (const { label, requires, choiceLine } of rules) {
    if (
      !requires?.length ||
      !requires.some((r) => !r.valueInput && r.recording) ||
      requires.some(
        (r) =>
          r.byName || (r.valueInput ? !isSwitch(r.buttonId) : !r.recording && !r.partition),
      )
    )
      return false;
    if (reserved.has(label.trackingId)) {
      if (!choiceLine || lines.get(label.trackingId) !== choiceLine)
        return false;
    } else {
      reserved.add(label.trackingId);
      if (choiceLine) lines.set(label.trackingId, choiceLine);
    }
  }
  return true;
}

// An Inactive display has no down edge of its own. Only explicit local
// controls may drive it. Archived roles and names are never inferred.
export function passiveLabels(
  layout: CodeWindowLayout,
  toggles: ReadonlyMap<string, ReadonlySet<string>>,
  reserved: ReadonlySet<string>,
) {
  const codes = new Set<string>();
  const programs = new Map<string, ActivationRules>();
  if (
    layout.nativeDraft ||
    layout.splitByTeam ||
    layout.buttons.some((b) => b.nativeOrigin) ||
    new Set(layout.buttons.map((b) => b.id)).size !== layout.buttons.length
  )
    return;
  const counts = new Map<string, number>();
  const controls = new Map<string, string>();
  for (const b of layout.buttons) {
    const id = b.scriptIdentifier;
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    if (!b.id || b.copiedRecordingKey || b.copiedShortcutEvent) continue;
    if (b.type === 'action' && !b.scriptSource?.trim()) codes.add(b.id);
    if (id && (codes.has(b.id) || toggles.has(b.id))) controls.set(id, b.id);
  }
  if (!codes.size) return;
  const tracking = new Set(reserved);
  for (const b of layout.buttons) {
    if (
      b.type !== 'inactive' ||
      !b.scriptSource ||
      !b.id ||
      b.hotkey ||
      b.copiedRecordingKey ||
      b.copiedShortcutEvent ||
      layout.buttonLinks?.some(
        (edge) => edge.fromButtonId === b.id || edge.toButtonId === b.id,
      )
    )
      continue;
    const bound = bindActivationLabels(
      b.scriptSource,
      b.scriptIdentifier ?? '',
      controls,
      counts,
      undefined,
      {
        controls: new Map(),
        index: new Map(),
        self: b.name,
        passive: true,
        nativeState: true,
      },
    );
    if (
      !bound?.ok ||
      bound.feedback ||
      !bound.value.length ||
      bound.value.some(
        (r) =>
          !r.requires?.length ||
          r.requires.some(
            (ref) => (!ref.valueInput && !ref.recording && !ref.partition) || ref.byName,
          ),
      )
    )
      continue;
    if (!reserveObserver(bound.value, tracking, (id) => toggles.has(id)))
      return;
    programs.set(b.id, bound.value);
  }
  if (!programs.size) return;
  return { codes, programs };
}

export type PassivePlan =
  | (NonNullable<ReturnType<typeof passiveLabels>> & {
      toggles?: ReadonlyMap<string, string>;
      idleFills?: ReadonlyMap<string, string>;
    })
  | undefined;

export function applyPassiveLabels(
  plan: PassivePlan,
  sessions: Record<string, ActiveRecordingSession>,
  scope: string,
  time: number,
  held: readonly string[],
  blocked: ReadonlySet<string>,
  duration?: number,
) {
  if (!plan || !Number.isFinite(time) || time < 0) return sessions;
  const rules = [...plan.programs.values()]
    .filter((program) =>
      program.every((rule) =>
        rule.requires?.every(
          (ref) =>
            !blocked.has(ref.buttonId) || plan.toggles?.has(ref.buttonId),
        ),
      ),
    )
    .flat();
  return applyActivationLabels(
    sessions,
    scope,
    time,
    rules,
    (id) => plan.codes.has(id) && !blocked.has(id),
    duration,
    // Only sessions can establish a Code state. A stale switch ID must
    // never satisfy a Code guard in a different projection.
    held.filter((id) => !plan.codes.has(id)),
  );
}
