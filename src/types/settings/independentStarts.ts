import { isNativeShortcut } from './nativeShortcut';
import type { CodeWindowButton, CodeWindowLayout } from './coreTypes';

export type StartPlan = {
  targets: string[];
  stops: string[];
  labels: { id: string; target: string }[];
};

function local(
  button: CodeWindowButton | undefined,
): button is CodeWindowButton {
  return (
    !!button?.id &&
    !button.nativeOrigin &&
    !button.copiedRecordingKey &&
    !button.copiedShortcutEvent
  );
}

export function localLabel(
  button: CodeWindowButton | undefined,
  mode: 'linked' | undefined,
) {
  return (
    local(button) &&
    button.type === 'label' &&
    button.labelTargetMode === mode &&
    !button.scriptSource?.trim() &&
    typeof button.labelValue === 'string' &&
    !!button.labelValue.trim()
  );
}

export function plainCode(
  button: CodeWindowButton | undefined,
): button is CodeWindowButton {
  return validRecordingCode(button) && !button.scriptSource?.trim();
}

export function validRecordingCode(
  button: CodeWindowButton | undefined,
): button is CodeWindowButton {
  return (
    local(button) &&
    button.type === 'action' &&
    [button.leadTimeSeconds, button.lagTimeSeconds].every(
      (s) => s === undefined || (Number.isFinite(s) && s >= 0),
    ) &&
    (button.extendOnRepeat === undefined ||
      typeof button.extendOnRepeat === 'boolean') &&
    (button.recordingMode === undefined ||
      (button.recordingMode === 'single-click' && !!button.lagTimeSeconds))
  );
}

// An explicit local start may carry Cocoa keys in a working copy. Only
// admit two independent manual controls with one local edge. Neither native
// endpoints nor implicit transitive starts can enter through this path.
export function isolatedKeyedPair(
  layout: CodeWindowLayout,
  source: CodeWindowButton,
  target: CodeWindowButton,
  labelTarget = false,
): boolean {
  if (
    !layout.nativeDraft ||
    source.id === target.id ||
    (!labelTarget && source.name === target.name) ||
    (labelTarget &&
      (target.type !== 'label' || target.labelTargetMode !== undefined)) ||
    !(source.copiedShortcutEvent || target.copiedShortcutEvent)
  )
    return false;
  for (const b of [source, target]) {
    if (
      b.nativeOrigin ||
      b.hotkey ||
      b.scriptSource ||
      b.scriptIdentifier ||
      b.copiedRecordingKey ||
      b.recordingMode !== undefined ||
      b.lagTimeSeconds !== undefined ||
      b.extendOnRepeat !== undefined ||
      b.notePrompt !== undefined ||
      (b.copiedShortcutEvent !== undefined &&
        !isNativeShortcut(b.copiedShortcutEvent)) ||
      (labelTarget && b === target
        ? b.leadTimeSeconds !== undefined
        : !plainCode({ ...b, copiedShortcutEvent: undefined }))
    )
      return false;
  }
  const ids = new Set([source.id, target.id]);
  return (
    layout.buttonLinks?.filter(
      (l) => ids.has(l.fromButtonId) || ids.has(l.toButtonId),
    ).length === 1
  );
}

// Compile explicit STCW edges only. "activate" on a Code still means
// copy-on-completion. Neither a native integer nor a name opts into start.
export function independentStarts(
  layout: CodeWindowLayout,
  source: string,
): StartPlan | null {
  const links = layout.buttonLinks ?? [];
  const outgoing = links.filter(
    (l) => l.type === 'start' && l.fromButtonId === source,
  );
  const plan: StartPlan = { targets: [], stops: [], labels: [] };
  if (!outgoing.length) return plan;
  const buttons = new Map<string, CodeWindowButton | undefined>();
  for (const button of layout.buttons)
    buttons.set(button.id, buttons.has(button.id) ? undefined : button);
  const owner = buttons.get(source);
  const receiver =
    outgoing.length === 1 ? buttons.get(outgoing[0].toButtonId) : undefined;
  if (localLabel(owner, 'linked')) {
    // The result is applied to running destinations, never to the fresh
    // interval. A disconnected result remains dormant until retargeted.
    if (!plainCode(receiver) || receiver.recordingMode) return null;
    for (const link of links) {
      if (link === outgoing[0]) continue;
      const { fromButtonId: a, toButtonId: b, type } = link;
      if (a === receiver.id || b === receiver.id) return null;
      if (a !== source && b !== source) continue;
      const recipient = buttons.get(a === source ? b : a);
      if (
        !(type === 'exclusive' || (type === 'deactivate' && a === source)) ||
        !plainCode(recipient) ||
        recipient.name === receiver.name
      )
        return null;
    }
    return { ...plan, targets: [receiver.id] };
  }
  if (owner && receiver && isolatedKeyedPair(layout, owner, receiver))
    return { ...plan, targets: [receiver.id] };
  if (!plainCode(owner) || owner.recordingMode) return null;
  const ids = new Set([source]);
  const labels: CodeWindowButton[] = [];
  for (const { toButtonId: id } of outgoing) {
    const b = buttons.get(id);
    if (ids.has(id) || !local(b)) return null;
    ids.add(id);
    if (b.type === 'label' && b.labelTargetMode === 'linked') labels.push(b);
    else if (plainCode(b)) plan.targets.push(id);
    else return null;
  }
  const targets = new Set(plan.targets);
  const timed = (id: string) =>
    targets.has(id) && buttons.get(id)?.recordingMode === 'single-click';
  const restrictions = new Map<string, string>();
  for (const edge of links) {
    const { fromButtonId: a, toButtonId: b, type } = edge;
    if (!ids.has(a) && !ids.has(b)) continue;
    if (type === 'start' && a === source) continue;
    const other = ids.has(a) ? b : a;
    const here = ids.has(a) ? a : b;
    const peer = buttons.get(other);
    // Another independent source may use the same timed marker. The
    // validator checks each source. No chains or reverse activation.
    if (
      type === 'start' &&
      !ids.has(a) &&
      timed(b) &&
      plainCode(peer) &&
      !peer.recordingMode
    )
      continue;
    if (
      type === 'deactivate' &&
      !ids.has(a) &&
      buttons.get(b)?.type === 'action' &&
      peer?.type === 'action' &&
      !peer.nativeOrigin
    )
      continue;
    // A separate scoped Label can finish a running Code by ID. It is
    // never itself pressed or attached by the start that opens that Code.
    if (
      type === 'deactivate' &&
      !ids.has(a) &&
      buttons.get(b)?.type === 'action' &&
      localLabel(peer, 'linked')
    )
      continue;
    // A receiver may carry its own explicit opening label. The transition
    // validator also checks group uniqueness and rejects other writers.
    if (
      type === 'label-after' &&
      targets.has(a) &&
      !ids.has(b) &&
      localLabel(peer, undefined)
    )
      continue;
    // Manual source switches are independent of the receiver. Never
    // cascade stops through a receiver, or stop a Code we are opening.
    if (
      (type === 'exclusive' || (type === 'deactivate' && a === source)) &&
      here === source &&
      !ids.has(other) &&
      plainCode(peer) &&
      !peer.recordingMode
    ) {
      if (plan.stops.includes(other)) return null;
      plan.stops.push(other);
      continue;
    }
    if (type !== 'exclusive' || a === b) return null;
    const labelId = buttons.get(here)?.type === 'label' ? here : other;
    const codeId = labelId === here ? other : here;
    const label = buttons.get(labelId);
    if (
      label?.type === 'label' &&
      label.labelTargetMode === 'linked' &&
      !label.nativeOrigin &&
      buttons.get(codeId)?.type === 'action'
    ) {
      if (ids.has(labelId)) {
        if (!timed(codeId) || restrictions.has(labelId)) return null;
        restrictions.set(labelId, codeId);
      }
      continue;
    }
    return null;
  }
  const groups = new Set<string>();
  for (const label of labels) {
    const target = restrictions.get(label.id);
    if (
      !target ||
      typeof label.name !== 'string' ||
      !label.name.trim() ||
      typeof label.labelValue !== 'string' ||
      !label.labelValue.trim()
    )
      return null;
    // Only a direct read of this initiating Code's stable title is safe.
    if (label.scriptSource?.trim()) {
      const id = /^RENAME[ \t]+#"([\w-]+)"$/i.exec(
        label.scriptSource.trim(),
      )?.[1];
      if (
        !id ||
        owner.scriptIdentifier !== id ||
        layout.buttons.filter((b) => b.scriptIdentifier === id).length !== 1
      )
        return null;
    }
    const key = JSON.stringify([target, label.name]);
    if (groups.has(key)) return null;
    groups.add(key);
    plan.labels.push({ id: label.id, target });
  }
  // Never combine a receiver's opening labels with labels already
  // supplied by the source. There is no implicit writer precedence.
  if (
    links.some(
      (l) =>
        l.type === 'label-after' &&
        plan.labels.some((label) => label.target === l.fromButtonId),
    )
  )
    return null;
  return plan;
}

export function validIndependentStarts(layout: CodeWindowLayout) {
  const sources = new Set(
    layout.buttonLinks
      ?.filter((l) => l.type === 'start')
      .map((l) => l.fromButtonId),
  );
  for (const source of sources) {
    if (independentStarts(layout, source) === null) return false;
  }
  return true;
}

// A working graph can replace several intervals in one gesture. A detached
// click must refer to the recording set and clock shown when it was made.
// Do not grant authority to an imported edge or a copied native shortcut.
export function localStartParticipants(
  layout: CodeWindowLayout | null | undefined,
) {
  const edges = layout?.buttonLinks;
  if (!edges?.some((edge) => edge.type === 'start')) return;
  const own = new Set(
    layout?.buttons
      .filter((b) => local(b) && (b.type === 'action' || b.type === 'label'))
      .map((b) => b.id),
  );
  const adjacent = new Map<string, string[]>();
  const pending: string[] = [];
  for (const { type, fromButtonId: a, toButtonId: b } of edges) {
    if (!own.has(a) || !own.has(b)) continue;
    if (!adjacent.has(a)) adjacent.set(a, []);
    if (!adjacent.has(b)) adjacent.set(b, []);
    adjacent.get(a)!.push(b);
    adjacent.get(b)!.push(a);
    if (type === 'start') pending.push(a);
  }
  const ids = new Set<string>();
  for (const id of pending) {
    if (ids.has(id)) continue;
    ids.add(id);
    for (const peer of adjacent.get(id) ?? []) pending.push(peer);
  }
  return ids.size ? ids : undefined;
}
