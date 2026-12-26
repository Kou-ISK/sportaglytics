import type { CodeWindowButton } from '../../../../../types/settings/coreTypes';

export type PushMember = { button: CodeWindowButton; down: boolean; seconds: number };
export type PushStep = {
  parentId: string;
  targetId: string;
  down: boolean;
  /** Seconds from the parent's activation, independent of its lead. */
  seconds: number;
};
export type PushSequence = {
  source: 'code';
  effect: 'sequence';
  steps: readonly PushStep[];
};

// A receiver belongs to exactly one parent. Independent rows make the
// evaluation order irrelevant. Publish no sub-route before validating
// the entire tree, including descendants of delayed buttons.
export function compilePushTree(
  root: CodeWindowButton,
  plans: ReadonlyMap<CodeWindowButton, readonly PushMember[]>,
  eligible: (receiver: CodeWindowButton) => boolean,
): Map<string, PushSequence> | undefined {
  const routes = new Map<string, PushSequence>();
  const names = new Set([root.name]);
  const ids = new Set([root.id]);
  const direction = plans.get(root)?.[0]?.down;
  if (direction === undefined) return;
  function visit(parent: CodeWindowButton): PushStep[] | undefined {
    const steps: PushStep[] = [];
    for (const { button, down, seconds } of plans.get(parent) ?? []) {
      if (
        ids.size > 32 || ids.has(button.id) || names.has(button.name) ||
        down !== direction || (!down && plans.has(button)) || !eligible(button)
      ) return;
      ids.add(button.id);
      names.add(button.name);
      // Each manual press on an intermediate Code gets just its subtree.
      const children = visit(button);
      if (!children) return;
      steps.push({ parentId: parent.id, targetId: button.id, down, seconds }, ...children);
    }
    if (steps.length)
      routes.set(parent.id, { source: 'code', effect: 'sequence', steps });
    return steps;
  }
  if (visit(root)) return routes;
}
