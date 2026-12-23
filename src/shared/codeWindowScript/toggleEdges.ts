import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../types/settings/coreTypes';

import { stateIndex, isReservedVariable } from './stateReferences';
import { linesOf } from './instanceCount';

// Code & Report Events: highlight the pressed switch using its own state.
// Only a complete two-line program and a plain local palette swatch qualify.
function highlight(source: string) {
  const lines = linesOf(source);
  if (lines.length !== 2) return;
  const self = /^(\$[a-z]\w*)\s*=\s*\(\s*\$this_button\s*\)$/i.exec(lines[0]);
  const when =
    /^if\s*\(\s*button\s+(\$\w+)\s+state\s*(?:=\s*1|(?:!=|>)\s*0)\s*,\s*button\s+color\s*#(?:"([^"\\]+)"|'([^'\\]+)')\s*\)$/i.exec(
      lines[1],
    );
  if (self && when && !isReservedVariable(self[1]) && self[1] === when[1])
    return when[2] ?? when[3];
}

export function independentToggle(b: CodeWindowButton, fill?: string): boolean {
  return (
    b.type === 'toggle' &&
    !b.nativeOrigin &&
    (!b.scriptSource?.trim() || !!fill) &&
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
  return resolveSwitches(layout).peers;
}

export function resolveSwitches(layout: CodeWindowLayout) {
  const peers = new Map<string, Set<string>>();
  const fills = new Map<string, string>();
  const ids = stateIndex(layout.buttons).id;
  const connected = new Set(
    layout.buttonLinks?.flatMap((link) => [link.fromButtonId, link.toButtonId]),
  );
  const invalid = new Set<string>();
  const seen = new Set<string>();
  for (const button of layout.buttons) {
    if (seen.has(button.id)) invalid.add(button.id);
    seen.add(button.id);
  }
  for (const button of layout.buttons) {
    if (button.type !== 'toggle') continue;
    const ref = button.scriptSource && highlight(button.scriptSource);
    const swatch = ref ? ids.get(ref) : null;
    const fill =
      swatch &&
      swatch.type === 'inactive' &&
      !swatch.nativeOrigin &&
      !invalid.has(swatch.id) &&
      !connected.has(swatch.id) &&
      !swatch.hotkey &&
      !swatch.scriptSource?.trim() &&
      swatch.color &&
      /^#[\da-f]{6}$/i.test(swatch.color)
        ? swatch.color
        : undefined;
    if (independentToggle(button, fill)) {
      peers.set(button.id, new Set());
      if (fill) fills.set(button.id, fill);
    }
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
  return { peers, fills };
}

export function changeSwitch(
  previous: readonly string[],
  id: string,
  peers: ReadonlySet<string>,
): readonly string[] {
  if (previous.includes(id)) return previous.filter((key) => key !== id);
  return [...previous.filter((key) => !peers.has(key)), id];
}
