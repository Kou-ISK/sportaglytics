import { linkedLabel } from './linkedLabel';
import { stateIndex } from '../../../../../shared/codeWindowScript/stateReferences';
import { readPushProgram } from '../../../../../shared/codeWindowScript/pushProgram';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import { isNativeButtonOrigin } from '../../../../../types/settings/nativeDraft';

export type PushSequence = {
  source: 'code';
  effect: 'sequence';
  steps: readonly { targetId: string; down: boolean; seconds: number }[];
};
export type PushRoute = PushSequence | ImmediateRoute;
type ImmediateRoute = {
  source: 'code';
  effect: 'activate' | 'deactivate' | 'activate-label';
  targetId: string;
  additionalTargetIds?: readonly string[];
  /** Conflicting DOWN/UP conditions may not be simultaneously true. */
  opposingIds?: readonly string[];
};

/** Bind from authored fields each time. No persisted classification, numeric
 * link mapping, or effect on opening, re-rendering or restoring a document. */
export function bindNativePush(
  layout: CodeWindowLayout,
  direct: ReadonlyMap<string, CodeWindowButton>,
  blocked: (button: CodeWindowButton) => boolean,
  selfCounts: ReadonlySet<string>,
): { routes: Map<string, PushRoute>; targets: Set<string> } {
  const routes = new Map<string, PushRoute>();
  const targets = new Set<string>();
  const draft = layout.nativeDraft;
  if (
    !draft ||
    !direct.size ||
    draft.omittedWindowFields.length ||
    draft.omittedButtonFields.length ||
    draft.omittedLinkFields.length ||
    draft.omittedScriptFields.length
  )
    return { routes, targets };

  const index = stateIndex(layout.buttons);
  const byId = index.id;
  type Member = { button: CodeWindowButton; down: boolean; seconds: number };
  const plans = new Map<CodeWindowButton, Member[]>();
  const sources = new Map<CodeWindowButton, Map<CodeWindowButton, boolean>>();
  for (const button of layout.buttons) {
    if (button.type !== 'native' || !button.scriptSource) continue;
    const program = readPushProgram(button.scriptSource);
    if (!program) continue;
    const triggers = new Map<CodeWindowButton, boolean>();
    for (const {reference, down} of program) {
      const trigger = index[reference.by].get(reference.key);
      if (!trigger || triggers.has(trigger) ||
          (trigger.scriptIdentifier && byId.get(trigger.scriptIdentifier) !== trigger))
        break;
      triggers.set(trigger, down);
    }
    // Missing or aliased controls block the entire receiver. Do not
    // accidentally reduce a two-way control to a start-only button.
    if (triggers.size !== program.length) continue;
    sources.set(button, triggers);
    for (const [trigger, down] of triggers) {
      const group = plans.get(trigger) ?? [];
      group.push({ button, down, seconds: program[0].seconds });
      plans.set(trigger, group);
    }
  }
  function eligible(button: CodeWindowButton) {
    return (
      button.type === 'native' &&
      !blocked(button) &&
      button.id.trim() &&
      button.name.trim() &&
      !button.hotkey &&
      !button.copiedRecordingKey &&
      !button.copiedShortcutEvent &&
      isNativeButtonOrigin(button.nativeOrigin)
    );
  }
  function manual(button: CodeWindowButton) {
    const candidate = direct.get(button.id);
    return (
      eligible(button) &&
      button.nativeOrigin?.role === 'code' &&
      candidate?.type === 'action' &&
      candidate.recordingMode === undefined
    );
  }
  // Every receiver must independently describe the same operation.
  // No ordering is needed if the rows (or label groups) are disjoint.
  // Resolve the entire set before making any member executable.
  function bindGroup(
    source: CodeWindowButton,
    members: Member[],
  ): ImmediateRoute | undefined {
    if (
      !manual(source) ||
      (source.scriptSource !== undefined && !selfCounts.has(source.id)) ||
      members.length > 32
    )
      return;
    const names = new Set([source.name]);
    const groups = new Set<string>();
    const ids: string[] = [];
    let effect: ImmediateRoute['effect'] | undefined;
    for (const { button, down, seconds } of members) {
      if (seconds) return;
      const id = button.scriptIdentifier;
      if ((id && byId.get(id) !== button) || plans.has(button)) return;
      const label =
        down && eligible(button) && linkedLabel(direct.get(button.id));
      const next = label ? 'activate-label' : down ? 'activate' : 'deactivate';
      if (effect && effect !== next) return;
      if (label) {
        if (groups.has(label.group)) return;
        groups.add(label.group);
      } else {
        if (!manual(button) || names.has(button.name)) return;
        names.add(button.name);
      }
      effect = next;
      ids.push(button.id);
    }
    if (!effect) return;
    return {
      source: 'code',
      effect,
      targetId: ids[0],
      ...(ids.length > 1 ? { additionalTargetIds: ids.slice(1) } : {}),
    };
  }
  // Only start at an independent root. Each receiver has exactly one
  // incoming clause. Orphans and cycles cannot produce a runnable suffix.
  // A chain propagates only DOWN transitions, never presumed UP ordering.
  function sequence(root: CodeWindowButton, first: Member) {
    if (
      !manual(root) ||
      (root.scriptSource !== undefined && !selfCounts.has(root.id))
    )
      return;
    const names = new Set([root.name]);
    const path: Member[] = [];
    let member = first;
    for (;;) {
      const { button, down } = member;
      const id = button.scriptIdentifier;
      if (
        path.length >= 32 ||
        sources.get(button)?.size !== 1 ||
        !manual(button) ||
        names.has(button.name) ||
        (id && byId.get(id) !== button)
      )
        return;
      names.add(button.name);
      path.push(member);
      const children = plans.get(button);
      if (!children) break;
      if (!down || children.length !== 1 || !children[0].down) return;
      member = children[0];
    }
    const steps = path.map(({ button, down, seconds }) => ({
      targetId: button.id,
      down,
      seconds,
    }));
    // Manually pressing a middle button starts only its own suffix.
    for (const [i, step] of steps.entries()) {
      const source = i === 0 ? root.id : steps[i - 1].targetId;
      routes.set(source, {
        source: 'code',
        effect: 'sequence',
        steps: steps.slice(i),
      });
      targets.add(step.targetId);
    }
  }
  // Resolve connected groups of independent manual controls as one
  // transaction. A receiver may be shared, but may not itself be a trigger.
  // Single-source chains continue through the established sequence path.
  const shared = new Set<CodeWindowButton>();
  for (const triggers of sources.values()) {
    if (triggers.size < 2) continue;
    const first = triggers.keys().next().value;
    if (!first || shared.has(first)) continue;
    const group = new Set([first]);
    const receivers = new Set<CodeWindowButton>();
    for (const source of group) {
      shared.add(source);
      for (const { button } of plans.get(source) ?? []) {
        if (receivers.has(button)) continue;
        receivers.add(button);
        for (const peer of sources.get(button)?.keys() ?? []) group.add(peer);
      }
    }
    if (group.size > 32 || receivers.size > 32 ||
        new Set([...group, ...receivers].map(b => b.name)).size !== group.size + receivers.size)
      continue;
    const ready = new Map<string, ImmediateRoute>();
    for (const source of group) {
      const members = plans.get(source);
      const route = members && bindGroup(source, members);
      if (!members || !route || route.effect === 'activate-label') break;
      const opposingIds = new Set<string>();
      for (const { button, down } of members) {
        for (const [peer, starts] of sources.get(button) ?? []) {
          if (starts !== down) opposingIds.add(peer.id);
        }
      }
      ready.set(source.id, { ...route, opposingIds: [...opposingIds] });
    }
    if (ready.size !== group.size) continue;
    for (const [id, route] of ready) routes.set(id, route);
    for (const button of receivers) targets.add(button.id);
  }
  for (const [source, members] of plans) {
    if (shared.has(source)) continue;
    if (
      members.length === 1 &&
      (members[0].seconds || plans.has(members[0].button))
    ) {
      sequence(source, members[0]);
      continue;
    }
    const route = bindGroup(source, members);
    if (!route) continue;
    routes.set(source.id, route);
    for (const { button } of members) targets.add(button.id);
  }
  return { routes, targets };
}
