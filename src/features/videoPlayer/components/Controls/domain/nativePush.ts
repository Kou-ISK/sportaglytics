import { validRecordingCode } from '../../../../../types/settings/independentStarts';
import { authoredProgram } from './authoredProgram';
import { executionSource, hasLegacyRecordingOmissions, literalRecordingProgram } from './nativeProgram';
import { linkedLabel } from './linkedLabel';
import { stateIndex } from '../../../../../shared/codeWindowScript/stateReferences';
import { readPushProgram } from '../../../../../shared/codeWindowScript/pushProgram';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import { isNativeButtonOrigin } from '../../../../../types/settings/nativeDraft';
import { compilePushTree, type PushMember, type PushSequence } from './pushTree';

type Handoff = {
  source: 'code';
  effect: 'handoff';
  startIds: readonly string[];
  stopIds: readonly string[];
  opposingIds: readonly string[];
};
export type PushRoute = PushSequence | ImmediateRoute | Handoff;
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
  const local = authoredProgram(layout);
  if (!local && (
    !draft ||
    !direct.size ||
    draft.omittedWindowFields.length ||
    hasLegacyRecordingOmissions(layout) ||
    !literalRecordingProgram(layout)
  ))
    return { routes, targets };

  const index = stateIndex(layout.buttons);
  const byId = index.id;
  const plans = new Map<CodeWindowButton, PushMember[]>();
  const invalidTimers = new Set<CodeWindowButton>();
  const sources = new Map<CodeWindowButton, Map<CodeWindowButton, boolean>>();
  for (const button of layout.buttons) {
    if (!button.scriptSource || (!local && button.type !== 'native')) continue;
    const timers = new Set<CodeWindowButton>();
    const program = readPushProgram(button.scriptSource, !local, ref => {
      const trigger = index[ref.by].get(ref.key);
      if (trigger) timers.add(trigger);
    });
    if (!program) {
      for (const trigger of timers) invalidTimers.add(trigger);
      continue;
    }
    const triggers = new Map<CodeWindowButton, boolean>();
    for (const { reference, down } of program) {
      const trigger = index[reference.by].get(reference.key);
      if (!trigger || triggers.has(trigger) ||
          (trigger.scriptIdentifier && byId.get(trigger.scriptIdentifier) !== trigger))
        break;
      triggers.set(trigger, down);
    }
    // Missing or aliased controls block the entire receiver. Do not
    // accidentally reduce a two-way control to a start-only button.
    if (triggers.size !== program.length) {
      for (const trigger of timers) invalidTimers.add(trigger);
      continue;
    }
    sources.set(button, triggers);
    for (const [trigger, down] of triggers) {
      const group = plans.get(trigger) ?? [];
      group.push({ button, down, seconds: program[0].seconds });
      plans.set(trigger, group);
    }
  }
  function eligible(button: CodeWindowButton) {
    if (invalidTimers.has(button)) return false;
    if (local)
      return !blocked(button) && !!button.id.trim() && !!button.name.trim() &&
        (button.type === 'label' || validRecordingCode(button)) && !button.labelTargetMode;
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
  function code(button: CodeWindowButton) {
    return (
      eligible(button) &&
      (local ? button.type === 'action' :
        button.nativeOrigin?.role === 'code' && direct.get(button.id)?.type === 'action')
    );
  }
  // Saving removes a cleared local script. Give an edited STCW the
  // same trigger before and after reopening. Never normalize raw fields.
  function triggerSource(button: CodeWindowButton) {
    return local && button.scriptSource === '' ? undefined : executionSource(button, draft);
  }
  function manual(button: CodeWindowButton) {
    return code(button) && (local ? button : direct.get(button.id))?.recordingMode === undefined;
  }
  // Every receiver must independently describe the same operation.
  // No ordering is needed if the rows (or label groups) are disjoint.
  // Resolve the entire set before making any member executable.
  function bindGroup(
    source: CodeWindowButton,
    members: PushMember[],
  ): ImmediateRoute | undefined {
    if (
      !code(source) ||
      (triggerSource(source) !== undefined && !selfCounts.has(source.id)) ||
      members.length > 32
    )
      return;
    const names = new Set([source.name]);
    const groups = new Set<string>();
    const ungrouped = new Set<string>();
    const ids: string[] = [];
    let effect: ImmediateRoute['effect'] | undefined;
    for (const { button, down, seconds } of members) {
      if (seconds) return;
      const id = button.scriptIdentifier;
      if ((id && byId.get(id) !== button) || plans.has(button)) return;
      const label =
        down && eligible(button) && linkedLabel(local ? button : direct.get(button.id), local);
      const next = label ? 'activate-label' : down ? 'activate' : 'deactivate';
      if (effect && effect !== next) return;
      if (label) {
        // A group has a single slot. Explicitly ungrouped values are
        // additive, so two different values need no write ordering.
        const slots = label.group ? groups : ungrouped;
        const key = label.group || label.name;
        if (slots.has(key)) return;
        slots.add(key);
      } else {
        // A timer may drive labels on activation, never start or stop a
        // peer whose lifetime relative to that timer is not established.
        if (!manual(source) || !manual(button) || names.has(button.name)) return;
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
  function sequence(root: CodeWindowButton) {
    if (
      !manual(root) ||
      (triggerSource(root) !== undefined && !selfCounts.has(root.id))
    ) return;
    const tree = compilePushTree(root, plans, button =>
      sources.get(button)?.size === 1 &&
      !!manual(button) &&
      (!button.scriptIdentifier || byId.get(button.scriptIdentifier) === button),
    );
    if (!tree) return;
    for (const [id, route] of tree) routes.set(id, route);
    for (const step of tree.get(root.id)?.steps ?? []) targets.add(step.targetId);
  }
  // Resolve connected groups of independent controls as one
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
    // A boundary can close one phase and open another. Never derive that
    // from an edge type: every receiver must spell out BOTH controls. The
    // ordinary one-direction compiler still checks each leg independently.
    const paired = [...receivers].every(button => {
      const triggers = sources.get(button);
      return triggers?.size === 2 && new Set(triggers.values()).size === 2;
    });
    const ready = new Map<string, ImmediateRoute | Handoff>();
    for (const source of group) {
      const members = plans.get(source);
      if (!members) break;
      const opposingIds = new Set<string>();
      for (const { button, down } of members) {
        for (const [peer, starts] of sources.get(button) ?? []) {
          if (starts !== down) opposingIds.add(peer.id);
        }
      }
      const route = bindGroup(source, members);
      // A shared static Label may be independently pushed DOWN by any
      // one of its validated sources. Unlike a Code it has no on/off pair.
      if (route?.effect === 'activate-label') {
        ready.set(source.id, route);
        continue;
      }
      if (route) {
        ready.set(source.id, { ...route, opposingIds: [...opposingIds] });
        continue;
      }
      if (!paired) break;
      const starts = members.filter(member => member.down);
      const stops = members.filter(member => !member.down);
      if (bindGroup(source, starts)?.effect !== 'activate' ||
          bindGroup(source, stops)?.effect !== 'deactivate') break;
      ready.set(source.id, {
        source: 'code', effect: 'handoff',
        startIds: starts.map(member => member.button.id),
        stopIds: stops.map(member => member.button.id),
        opposingIds: [...opposingIds],
      });
    }
    if (ready.size !== group.size) continue;
    for (const [id, route] of ready) routes.set(id, route);
    for (const button of receivers) targets.add(button.id);
  }
  for (const [source, members] of plans) {
    if (shared.has(source)) continue;
    if (members.some(member => member.seconds || plans.has(member.button))) {
      sequence(source);
      continue;
    }
    const route = bindGroup(source, members);
    if (!route) continue;
    routes.set(source.id, route);
    for (const { button } of members) targets.add(button.id);
  }
  return { routes, targets };
}
