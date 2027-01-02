import {
  switchCaption,
  type SwitchCaption,
} from '../../../../../shared/codeWindowScript/dynamicSwitch';
import {
  bindActivationLabels,
  type ActivationRules,
} from '../../../../../shared/codeWindowScript/activationLabel';
import type { ResolvedButtonScript } from '../../../../../shared/codeWindowScript/resolveNames';
import { stateIndex } from '../../../../../shared/codeWindowScript/stateReferences';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { validRecordingCode } from '../../../../../types/settings/independentStarts';
import type { ActiveRecordingSession } from '../hooks/useActiveRecordings';
import { getDueAutomaticRecordingEnd } from './automaticRecording';
import { applyActivationLabels } from './activationLabels';
import { authoredProgram } from './authoredProgram';
import type { PassivePlan } from './passiveLabels';

type SwitchPlan = {
  choices: SwitchCaption['choices'];
  peers: Set<string>;
  rules: ActivationRules;
  on: number;
  off: number;
  show: boolean;
};
type DynamicPlan = { switches: Map<string, SwitchPlan>; codes: Set<string> };

// The explicit controls form a closed, bounded DAG, rooted in recording
// Codes. Every track and exclusive peer is checked before granting a press.
export function dynamicSwitches(
  doc: CodeWindowLayout,
  statuses: ReadonlyMap<string, ResolvedButtonScript>,
  passive: PassivePlan,
  reserved: ReadonlySet<string>,
): DynamicPlan | undefined {
  if (
    !authoredProgram(doc) ||
    doc.splitByTeam ||
    !doc.buttons.some(
      (b) =>
        b.type === 'toggle' &&
        b.scriptSource &&
        /add\s+label/i.test(b.scriptSource),
    )
  )
    return;
  const byId = stateIndex(doc.buttons).id;
  const seen = new Set<string>();
  const controls = new Map<string, string>();
  const counts = new Map<string, number>();
  const codes = new Set<string>();
  const captions = new Map<string, SwitchCaption>();
  const peers = new Map<string, Set<string>>();
  for (const b of doc.buttons) {
    if (!b.id || seen.has(b.id)) return;
    seen.add(b.id);
    const key = b.scriptIdentifier;
    const status = statuses.get(b.id);
    if (
      validRecordingCode(b) &&
      b.name.trim() &&
      (!b.scriptSource?.trim() ||
        (status?.status === 'resolved' && status.effects.activationRules))
    )
      codes.add(b.id);
    if (!key || byId.get(key) !== b) continue;
    if (b.type === 'toggle' && b.scriptSource) {
      const parsed = switchCaption(b.scriptSource);
      if (parsed) {
        captions.set(b.id, parsed);
        peers.set(b.id, new Set());
      }
    }
    if (codes.has(b.id) || captions.has(b.id)) {
      controls.set(key, b.id);
      counts.set(key, 1);
    }
  }
  if (!codes.size || !captions.size) return;
  const edgeIds = new Set<string>();
  for (const { id, type, fromButtonId: a, toButtonId: b } of doc.buttonLinks ??
    []) {
    if (!id || edgeIds.has(id)) return;
    edgeIds.add(id);
    const left = peers.get(a),
      right = peers.get(b);
    if (!left && !right) continue;
    if (!left || !right || type !== 'exclusive' || a === b || left.has(b))
      return;
    left.add(b);
    right.add(a);
  }
  const tracking = new Set(reserved);
  for (const rules of passive?.programs.values() ?? [])
    for (const r of rules) tracking.add(r.label.trackingId);
  const switches = new Map<string, SwitchPlan>();
  for (const b of doc.buttons) {
    const parsed = captions.get(b.id);
    const neighbors = peers.get(b.id);
    if (!parsed || !neighbors || !b.scriptIdentifier) continue;
    const choices: SwitchPlan['choices'] = [];
    for (const choice of parsed.choices) {
      const ids: string[] = [];
      for (const key of choice.ids) {
        const ref = controls.get(key);
        if (!ref || ref === b.id || neighbors.has(ref)) return;
        // Multiple titles require explicit pairwise exclusion between
        // their selectors. No implicit last-write-wins convention.
        if (
          choices.some((other) =>
            other.ids.some((id) => !peers.get(id)?.has(ref)),
          )
        )
          return;
        ids.push(ref);
      }
      choices.push({ ids, name: choice.name });
    }
    const bound = bindActivationLabels(
      parsed.labels,
      b.scriptIdentifier,
      controls,
      counts,
    );
    if (!bound?.ok || bound.feedback || bound.value.length !== choices.length)
      return;
    const remaining = new Set(choices.map((c) => c.ids[0]));
    for (const rule of bound.value) {
      if (tracking.has(rule.label.trackingId)) return;
      tracking.add(rule.label.trackingId);
      const refs = rule.requires ?? [];
      if (choices.length === 1 && !refs.length) continue;
      if (
        refs.length !== 1 ||
        !refs[0].recording ||
        refs[0].byName ||
        !remaining.delete(refs[0].buttonId) ||
        !choices.some(
          (c) => c.ids.length === 1 && c.ids[0] === refs[0].buttonId,
        )
      )
        return;
    }
    switches.set(b.id, {
      choices,
      peers: neighbors,
      rules: bound.value,
      on: parsed.on,
      off: parsed.off,
      show: parsed.show,
    });
  }
  const sorted = new Map<string, SwitchPlan>();
  for (let depth = 0; depth < 8 && sorted.size < switches.size; depth++) {
    const ready = new Set([...codes, ...sorted.keys()]);
    for (const [id, plan] of switches) {
      if (plan.choices.every((c) => c.ids.every((ref) => ready.has(ref))))
        sorted.set(id, plan);
    }
  }
  if (sorted.size === switches.size) return { switches: sorted, codes };
}

export function switchNames(
  plan: DynamicPlan,
  active: ReadonlySet<string>,
): Map<string, string> {
  const names = new Map<string, string>();
  for (const [id, control] of plan.switches) {
    const choices = control.choices.filter((c) =>
      c.ids.some(
        (ref) => active.has(ref) && (plan.codes.has(ref) || names.has(ref)),
      ),
    );
    if (choices.length === 1) names.set(id, choices[0].name);
  }
  return names;
}

export function pressDynamicSwitch(
  plan: DynamicPlan,
  id: string,
  scope: string,
  time: number,
  sessions: Record<string, ActiveRecordingSession>,
  held: readonly string[],
  duration?: number,
): Record<string, ActiveRecordingSession> | undefined {
  const control = plan.switches.get(id);
  if (!control || !Number.isFinite(time) || time < 0) return;
  if (held.includes(id)) return sessions;
  const live = new Set(held.filter((key) => plan.switches.has(key)));
  for (const s of Object.values(sessions)) {
    if (
      s.source?.scope === scope &&
      plan.codes.has(s.source.buttonId) &&
      getDueAutomaticRecordingEnd(s, time, duration) === null
    )
      live.add(s.source.buttonId);
  }
  const names = switchNames(plan, live);
  if (!names.has(id)) return;
  return applyActivationLabels(
    sessions,
    scope,
    time,
    control.rules,
    (key) => plan.codes.has(key),
    duration,
    held.filter((key) => names.has(key)),
  );
}
