import { containsUnresolvedTeamPlaceholder } from '../../../../../utils/teamPlaceholder';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import {
  independentStarts,
  localLabel,
} from '../../../../../types/settings/independentStarts';
import type { EffectiveLink } from '../effectiveLinks';

interface LinkedLabelOperation {
  labelNames: string[];
  stopNames: string[];
  startIds: string[];
}

/** Match only explicit canvas IDs. Name-based legacy links are not routes. */
export const planLinkedLabelOperation = (
  links: EffectiveLink[],
  buttonId: string,
  getActiveKey: (id: string) => string | undefined,
): LinkedLabelOperation => {
  const labelNames = new Set<string>();
  const stopNames = new Set<string>();
  const stopIds = new Set<string>();
  const startIds = new Set<string>();
  for (const link of links) {
    const outgoing = link.fromId === buttonId;
    const targetId = outgoing
      ? link.toId
      : link.type === 'exclusive' && link.toId === buttonId
        ? link.fromId
        : undefined;
    if (!targetId || targetId === buttonId) continue;
    if (link.type === 'activate') {
      startIds.add(targetId);
      continue;
    }
    const activeKey = getActiveKey(targetId);
    if (activeKey === undefined) continue;
    labelNames.add(activeKey);
    if (link.type === 'deactivate') {
      stopNames.add(activeKey);
      stopIds.add(targetId);
    }
  }
  // Do not reopen a code as a side effect of stopping that same code.
  return {
    labelNames: [...labelNames],
    stopNames: [...stopNames],
    startIds: [...startIds].filter((id) => !stopIds.has(id)),
  };
};

// An explicit 'start' in a new local graph is different from a legacy
// 'activate'. Validate before writing the result or closing its recipient.
// undefined means no new row, null rejects the whole gesture.
export function nextLabelCode(
  layout: CodeWindowLayout | null,
  id: string,
  group: string,
  time: number | null,
  resolve: (
    id: string,
  ) => { button: CodeWindowButton; name: string } | undefined,
  active: (id: string) => string | undefined,
  occupied: (name: string) => boolean,
  unavailable?: ReadonlySet<string>,
) {
  if (
    !layout?.buttonLinks?.some(
      (l) => l.type === 'start' && l.fromButtonId === id,
    )
  )
    return;
  const plan = independentStarts(layout, id);
  if (
    !group.trim() ||
    containsUnresolvedTeamPlaceholder(group) ||
    !plan ||
    plan.targets.length !== 1 ||
    time === null ||
    !Number.isFinite(time) ||
    unavailable?.has(id) ||
    !localLabel(
      layout.buttons.find((b) => b.id === id),
      'linked',
    )
  )
    return null;
  const [next] = plan.targets;
  const target = resolve(next);
  if (!target || target.button.nativeOrigin || unavailable?.has(next))
    return null;
  if (active(next) !== undefined) return;
  if (occupied(target.name)) return null;
  return { ...target, time };
}
