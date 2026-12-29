import {projectBehavior} from '../workingBehavior';
import { validWorkingLinks } from '../../../../../../types/settings/workingLinks';
import {
  nativeCanvas,
  canvasIdentity,
} from '../../../../../../types/settings/workingCanvas';
// Only a fresh main-process comparison can authorize inference. A serialized layout,
// even one containing a valid-looking archive profile, is never an attestation.
import { inspectedSession, type Row } from './session';
import type { CodeWindowLayout } from '../../../../../../types/settings/coreTypes';
import type { ActiveRecordingSession } from '../../hooks/useActiveRecordings';
import type { LabelSelectionsMap } from '../../hooks/useLabelSelections';
import { projectNativeRecordingButton } from '../nativeRecordingButton';
import { hasObservedRecipient } from '../observedLabel';
import { resolveRecordingLayout } from '../nativeRecordingEdges';
import { recordingPolicy, startSession } from '../recordingGuards';

type Active = Record<string, ActiveRecordingSession>;
type Session = ReturnType<typeof inspectedSession> & {
  localIds?: ReadonlySet<string>;
};

export function sameRecordingInputs(
  original: CodeWindowLayout,
  current: CodeWindowLayout,
) {
  if (original === current) return validWorkingLinks(current) && !!nativeCanvas(original);
  const left = canvasIdentity(original);
  const right = canvasIdentity(current);
  return !!left && !!right && JSON.stringify(left) === JSON.stringify(right);
}

export function bindDirect(
  original: CodeWindowLayout | undefined,
  layout: CodeWindowLayout | null,
) {
  if (
    !original ||
    !layout ||
    !layout.nativeDraft?.links.length ||
    !sameRecordingInputs(original, layout)
  )
    return;
  let session: Session;
  try {
    const source = nativeCanvas(layout);
    if (!source) return;
    session = inspectedSession(source);
    const projected=projectBehavior(source,session.workingChoices);
    if(projected!==source)session=inspectedSession(projected);
    if (source !== layout)
      session.localIds = new Set(
        layout.buttons.slice(source.buttons.length).map((b) => b.id),
      );
  } catch {
    // A malformed or incompatible graph must never enable partial inference.
    return;
  }
  const linked = new Set(
    session.controls.filter((c) => c.linked).map((c) => c.id),
  );
  const controlled = new Set(linked);
  for (const [id, program] of session.programs)
    if ([...program.states].some((ref) => linked.has(ref))) controlled.add(id);
  // These Labels read linked Codes but have no edges of their own.
  // An actual endpoint may legitimately activate another Code while idle.
  const readers = new Set(
    layout.buttons
      .filter(
        (b) =>
          b.nativeOrigin?.role === 'label' &&
          controlled.has(b.id) &&
          !linked.has(b.id),
      )
      .map((b) => b.id),
  );
  return { layout, session, controlled, readers };
}
export type Direct = NonNullable<ReturnType<typeof bindDirect>>;

export function presentDirect(
  base: ReturnType<typeof resolveRecordingLayout>,
  direct: Direct | undefined,
  active: readonly string[],
  sessions: Record<
    string,
    {
      startTime: number;
      source?: { buttonId: string };
      color?: string;
      labelGate?: 'last' | 'blocked';
    }
  >,
) {
  if (!base.layout || !direct) return base;
  const { session, controlled, readers } = direct;
  const waiting = new Set(base.waiting);
  const nativeIssues=new Map(base.nativeIssues);
  const canLabel =
    !readers.size ||
    hasObservedRecipient(session.layout, new Set(active), sessions);
  const lookup = session.get([...active]);
  const draft = base.layout.nativeDraft;
  const statuses = new Map(base.statuses),
    unavailable = new Set(base.unavailable);
  const running = new Map(
    Object.entries(sessions).map(([name, r]) => [
      r.source?.buttonId,
      { name, color: r.color },
    ]),
  );
  const buttons = base.layout.buttons.map((b) => {
    if (!controlled.has(b.id)) return b;
    const raw = session.layout.buttons.find((x) => x.id === b.id)!;
    const c = lookup(b.id);
    const row = active.includes(b.id) ? running.get(b.id) : undefined;
    const btn = projectNativeRecordingButton(raw, new Set(), false, draft);
    if (
      typeof btn === 'string' ||
      session.blockedInitiator(b.id) ||
      (!row && !c) ||
      c?.kind === 'bridge'
    ) {
      unavailable.add(b.id);
      return b;
    }
    if (readers.has(b.id) && !canLabel) {
      unavailable.add(b.id);
      waiting.add(b.id);
      return b;
    }
    const name = row?.name ?? c!.name;
    statuses.set(b.id, {
      status: 'resolved',
      effects: {
        presentation: {
          ...c?.display,
          color: row?.color ?? c?.color,
          layer: c?.layer,
          opacity: c?.opacity,
          ...(row && session.ownLabels.get(b.id)?.feedback),
        },
      },
    });
    if(raw.workingBehavior)nativeIssues.set(b.id,'作業用の記録設定を適用中です。');
    unavailable.delete(b.id);
    return btn.type === 'label'
      ? { ...btn, name: c?.group ?? btn.name, labelValue: name }
      : { ...btn, name };
  });
  return {
    ...base,
    layout: { ...base.layout, buttons },
    statuses,
    nativeIssues,
    waiting,
    unavailable,
  };
}

type Input = {
  scope: string;
  id: string;
  time: number;
  duration?: number | null;
  sessions: Active;
  labels: LabelSelectionsMap;
};
const safe = (name: string) =>
  name.trim() !== '' && !(name in Object.prototype);
// Plan the whole event against the owner's live intervals, never against
// transient React state or the floating window's last rendered projection.
export function planDirect(
  session: Session,
  input: Input,
  deadlines: Map<string, number>,
) {
  const { scope, id, time, duration, sessions, labels } = input;
  if (
    !Number.isFinite(time) ||
    time < 0 ||
    (duration != null && time >= duration)
  )
    return;
  const seed: Row[] = [];
  const occupied = new Set<string>();
  for (const [name, r] of Object.entries(sessions)) {
    if (
      !r.source ||
      r.source.scope !== scope ||
      time < r.startTime ||
      !safe(name)
    )
      return;
    // Appended STCW rows are not targets of archived transitions. Keep
    // their labels and deadlines in the owner and reserve their row names.
    if (session.localIds?.has(r.source.buttonId)) {
      occupied.add(name);
      continue;
    }
    const grouped = Object.entries(labels[name] ?? {}).map(
      ([group, value]) => ({ group, value }),
    );
    const plain = (r.ungroupedLabels ?? []).map((value) => ({
      group: '',
      value,
    }));
    seed.push({
      id: r.source.buttonId,
      name,
      start: r.startTime,
      blocked: r.labelGate === 'blocked',
      labels: [...grouped, ...plain],
      color: r.color,
      timer: r.automatic && {
        deadline: r.automatic.deadline,
        lag: r.automatic.duration,
        extend: r.automatic.extendOnRepeat,
      },
    });
  }
  const ledger = session.create({ rows: seed, deadlines });
  const result = ledger.press(id, time);
  if (!result.ok) return;
  const rows = result.rows;
  const opening: Active = {};
  const running = seed
    .filter((r) => !r.timer || r.timer.deadline > time)
    .map((r) => r.id);
  const get = session.get(running);
  for (const [index, row] of rows.entries()) {
    if (!safe(row.name) || row.labels.some((l) => l.group && !safe(l.group)))
      return;
    if (row.end !== undefined) continue;
    if (occupied.has(row.name)) return;
    occupied.add(row.name);
    if (index < seed.length) continue;
    const origin = session.layout.buttons.find((b) => b.id === row.id);
    const c = get(row.id);
    if (!origin || !c || c.kind !== 'code' || c.name !== row.name) return;
    const policy = recordingPolicy(origin.nativeOrigin);
    const writes = session.ownLabels.get(row.id)?.labels;
    // Seed once, on opening only. A reactivation extending Lag is not a start.
    if (writes && rows.slice(0, seed.length).some((r) => r.end === undefined))
      return;
    opening[row.name] = {
      source: { scope, buttonId: row.id },
      ...policy,
      ...(writes &&
        policy.labelGate !== 'blocked' && { trackedLabels: [...writes] }),
      teamName: '',
      startTime: time,
      leadTimeSeconds: c.lead ?? 0,
      lagTimeSeconds: c.lag ?? 0,
      automatic: row.timer && {
        deadline: row.timer.deadline,
        duration: row.timer.lag,
        extendOnRepeat: row.timer.extend,
      },
      color: row.color ?? origin.color,
      activateTargets: [],
      activateTargetColors: {},
      liveNote: { id: crypto.randomUUID(), text: '' },
    };
  }
  // Do not depend on ECMAScript's ordering of integer-like action names.
  const prior = rows.slice(0, seed.length),
    added = rows.slice(seed.length);
  return { prior, added, opening, pending: ledger.pending() };
}
export type Plan = NonNullable<ReturnType<typeof planDirect>>;
export function withChanges(active: Active, rows: Row[], opening?: Active) {
  let next = active;
  for (const row of rows) {
    if (opening) next = startSession(next, row.name, opening[row.name]);
    const r = next[row.name];
    const plain = row.labels.filter((l) => !l.group).map((l) => l.value);
    // Grouped labels live in labelSelections, outside the recording
    // snapshot. A no-op clone here would invalidate the batch of the
    // next key from the same detached window before it could repaint.
    const prior = r.ungroupedLabels ?? [];
    if (
      !opening &&
      row.end === undefined &&
      r.automatic?.deadline === row.timer?.deadline &&
      prior.length === plain.length &&
      prior.every((v, i) => v === plain[i])
    )
      continue;
    if (next === active) next = { ...active };
    next[row.name] = {
      ...r,
      ungroupedLabels: plain,
      automatic:
        r.automatic && row.timer
          ? { ...r.automatic, deadline: row.timer.deadline }
          : r.automatic,
    };
  }
  return next;
}
export function withGroups(labels: LabelSelectionsMap, rows: Row[]) {
  const next = { ...labels };
  for (const row of rows)
    next[row.name] = Object.fromEntries(
      row.labels.filter((l) => l.group).map((l) => [l.group, l.value]),
    );
  return next;
}
