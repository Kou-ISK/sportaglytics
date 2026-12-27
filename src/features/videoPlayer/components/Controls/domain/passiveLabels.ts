import {
  bindActivationLabels,
  type ActivationRules,
} from '../../../../../shared/codeWindowScript/activationLabel';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import type { ActiveRecordingSession } from '../hooks/useActiveRecordings';
import { applyActivationLabels } from './activationLabels';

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
          r.requires.some((ref) => !ref.recording || ref.byName),
      )
    )
      continue;
    for (const { label } of bound.value) {
      if (tracking.has(label.trackingId)) return;
      tracking.add(label.trackingId);
    }
    programs.set(b.id, bound.value);
  }
  if (!programs.size) return;
  return { codes, programs };
}

export type PassivePlan = (NonNullable<ReturnType<typeof passiveLabels>> & {
  toggles?: ReadonlyMap<string, string>;
  idleFills?: ReadonlyMap<string, string>;
}) | undefined;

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
        rule.requires?.every((ref) => !blocked.has(ref.buttonId) || plan.toggles?.has(ref.buttonId)),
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
    held.filter(id => !plan.codes.has(id)),
  );
}
