import { linkedLabel } from './linkedLabel';
import {
  readStateDeclaration,
  readStateTerm,
  stateIndex,
  type StateReference,
} from '../../../../../shared/codeWindowScript/stateReferences';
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
};

// Hudl PUSH BUTTON DOWN / UP, Example 2. The command acts on the button
// carrying the script. The STATE reference inside the condition identifies the trigger.
// Only accept the complete literal command. No statistical window form,
// computed delay, other branches, or evaluation of arbitrary text.
function readPush(script: string) {
  if (script.length > 16_384) return;
  const lines = script.split(/\r\n?|\n/);
  if (lines.length > 128) return;
  const statements = lines
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('//'));
  // An immutable alias may stand for exactly the same STATE read. Reject
  // unused declarations and never treat a script as a string template.
  const aliases = new Map<string, StateReference>();
  if (statements.length === 2) {
    const state = readStateDeclaration(statements.shift()!);
    if (
      !state ||
      state.variable.toUpperCase() === 'THIS_BUTTON'
    )
      return;
    aliases.set(state.variable, state.reference);
  }
  if (statements.length !== 1) return;
  const start = /^if\s*\(/i.exec(statements[0]);
  if (!start) return;
  const guard = readStateTerm(statements[0].slice(start[0].length), aliases);
  if (
    !guard ||
    (aliases.size > 0 && !guard.variable) ||
    !guard.term.recording ||
    guard.operator !== ',' ||
    (guard.term.by === 'id' && !/^[a-zA-Z0-9]+$/.test(guard.term.key))
  )
    return;
  const action =
    /^\s*push\s+button\s+(down|up)(?:\s+with\s+delay\s+([1-9][0-9]{0,4}))?\s*\)$/i.exec(
      guard.rest,
    );
  if (!action) return;
  const seconds = Number(action[2] ?? 0);
  if (seconds <= 86400)
    return {
      reference: guard.term,
      down: action[1].toLowerCase() === 'down',
      seconds,
    };
}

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
  for (const button of layout.buttons) {
    if (button.type !== 'native' || !button.scriptSource) continue;
    const push = readPush(button.scriptSource);
    if (!push) continue;
    const trigger = index[push.reference.by].get(push.reference.key);
    if (!trigger || (trigger.scriptIdentifier && byId.get(trigger.scriptIdentifier) !== trigger))
      continue;
    // A name and an ID pointing at the same button form one atomic group.
    const group = plans.get(trigger) ?? [];
    group.push({ button, down: push.down, seconds: push.seconds });
    plans.set(trigger, group);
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
  ): PushRoute | undefined {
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
  for (const [source, members] of plans) {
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
