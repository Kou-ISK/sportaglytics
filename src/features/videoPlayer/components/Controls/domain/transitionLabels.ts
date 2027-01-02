import type { StartPlan } from '../../../../../types/settings/independentStarts';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import {
  transitionLinks,
  validTransitionLabels,
} from '../../../../../types/settings/transitionLabels';
import {
  containsUnresolvedTeamPlaceholder,
  type TeamContext,
} from '../../../../../utils/teamPlaceholder';
import { runtimeButtonName } from './runtimeButtonName';

export interface TransitionLabels {
  before: Record<string, string>;
  after: Record<string, string>;
}

// Read the saved graph but sample the resolved label text at activation.
// null rejects a malformed transaction. undefined leaves older files alone.
export function transitionLabels(
  source: CodeWindowLayout | null,
  projected: CodeWindowLayout | null,
  id: string,
  context: TeamContext,
  unavailable?: ReadonlySet<string>,
): TransitionLabels | null | undefined {
  if (!source) return;
  const links = transitionLinks(source, id);
  if (!links.length) return;
  if (!projected || unavailable?.has(id) || !validTransitionLabels(source))
    return null;
  const values: TransitionLabels = { before: {}, after: {} };
  for (const link of links) {
    const label = projected.buttons.find((b) => b.id === link.toButtonId);
    if (
      label?.type !== 'label' ||
      label.nativeOrigin ||
      !label.labelValue?.trim() ||
      unavailable?.has(label.id)
    )
      return null;
    const group = runtimeButtonName(label, context);
    const map = link.type === 'label-before' ? values.before : values.after;
    if (
      !group.trim() ||
      containsUnresolvedTeamPlaceholder(group) ||
      Object.hasOwn(map, group)
    )
      return null;
    Object.defineProperty(map, group, {
      value: label.labelValue,
      enumerable: true,
    });
  }
  return values;
}

// Resolve every label before changing a single running interval. The helper
// marker gets its value from the source, ordinary receivers from their own
// opening links. A group has one writer, even after team substitution.
export function initialStartLabels(
  source: CodeWindowLayout | null,
  projected: CodeWindowLayout | null,
  plan: StartPlan,
  context: TeamContext,
  unavailable?: ReadonlySet<string>,
) {
  const initial = new Map<string, Record<string, string>>();
  const entries = [...plan.labels];
  const targets = new Set(plan.targets);
  const openings =
    source?.buttonLinks?.filter(
      (l) => l.type === 'label-after' && targets.has(l.fromButtonId),
    ) ?? [];
  if (openings.length) {
    if (!source || !validTransitionLabels(source)) return null;
    for (const l of openings)
      entries.push({ id: l.toButtonId, target: l.fromButtonId });
  }
  for (const { id, target } of entries) {
    const label = projected?.buttons.find((b) => b.id === id);
    if (
      label?.type !== 'label' ||
      label.nativeOrigin ||
      !label.labelValue?.trim() ||
      unavailable?.has(id)
    )
      return null;
    const group = runtimeButtonName(label, context);
    const values = initial.get(target) ?? {};
    if (
      !group.trim() ||
      containsUnresolvedTeamPlaceholder(group) ||
      Object.hasOwn(values, group)
    )
      return null;
    initial.set(target, { ...values, [group]: label.labelValue });
  }
  return initial;
}
