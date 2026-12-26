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
