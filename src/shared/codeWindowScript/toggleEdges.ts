import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../types/settings/coreTypes';

export function independentToggle(b: CodeWindowButton): boolean {
  return (
    b.type === 'toggle' &&
    !b.nativeOrigin &&
    !b.scriptSource?.trim() &&
    !b.copiedRecordingKey &&
    !b.copiedShortcutEvent &&
    !!b.name.trim()
  );
}

/** Only explicit STCW endpoints. Reject a whole connected component on a
 * foreign or duplicate edge. Exclusion is pairwise, not transitive. */
export function toggleEdges(
  layout: CodeWindowLayout,
): ReadonlyMap<string, ReadonlySet<string>> {
  const peers = new Map<string, Set<string>>();
  const invalid = new Set<string>();
  const seen = new Set<string>();
  for (const button of layout.buttons) {
    if (seen.has(button.id)) invalid.add(button.id);
    seen.add(button.id);
    if (independentToggle(button)) peers.set(button.id, new Set());
  }
  const edges = new Set<string>();
  const repeated = new Set<string>();
  for (const { id } of layout.buttonLinks ?? []) {
    if (edges.has(id)) repeated.add(id);
    edges.add(id);
  }
  for (const {
    id,
    fromButtonId: a,
    toButtonId: b,
    type,
  } of layout.buttonLinks ?? []) {
    const left = peers.get(a),
      right = peers.get(b);
    if (!left && !right) continue;
    if (
      !left ||
      !right ||
      a === b ||
      type !== 'exclusive' ||
      left.has(b) ||
      !id ||
      repeated.has(id)
    ) {
      invalid.add(a);
      invalid.add(b);
    }
    left?.add(b);
    right?.add(a);
  }
  for (const id of invalid) {
    for (const neighbor of peers.get(id) ?? []) invalid.add(neighbor);
    peers.delete(id);
  }
  return peers;
}

export function changeSwitch(
  previous: readonly string[],
  id: string,
  peers: ReadonlySet<string>,
): readonly string[] {
  if (previous.includes(id)) return previous.filter((key) => key !== id);
  return [...previous.filter((key) => !peers.has(key)), id];
}
