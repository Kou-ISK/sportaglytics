import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../types/settings/coreTypes';

import { stateIndex, isReservedVariable } from './stateReferences';
import { readHighlight } from './activeCodeColor';
import { linesOf } from './instanceCount';

// Code & Report Events: highlight the pressed switch using its own state.
// Keep the original two-line STCW grammar. An explicit idle assignment
// must also match the complete three-line highlight grammar used by Codes.
function highlight(source: string) {
  const lines = linesOf(source);
  if (lines.length === 3) {
    const result = readHighlight(source);
    if (result?.idle) return { active: result.active.id, idle: result.idle.id };
    return;
  }
  if (lines.length !== 2) return;
  const self = /^(\$[a-z]\w*)\s*=\s*\(\s*\$this_button\s*\)$/i.exec(lines[0]);
  const when =
    /^if\s*\(\s*button\s+(\$\w+)\s+state\s*(?:=\s*1|(?:!=|>)\s*0)\s*,\s*button\s+color\s*#(?:"([^"\\]+)"|'([^'\\]+)')\s*\)$/i.exec(
      lines[1],
    );
  if (self && when && !isReservedVariable(self[1]) && self[1] === when[1])
    return { active: when[2] ?? when[3], idle: undefined };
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
  const idleFills = new Map<string, string>();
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
  const color = (ref: string) => {
    const swatch = ids.get(ref);
    return (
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
        : undefined
    );
  };
  for (const button of layout.buttons) {
    if (button.type !== 'toggle') continue;
    const ref = button.scriptSource ? highlight(button.scriptSource) : undefined;
    const fill = ref && color(ref.active);
    const idle = ref?.idle && color(ref.idle);
    if (ref?.idle && !idle) continue;
    if (independentToggle(button, fill)) {
      peers.set(button.id, new Set());
      if (fill) fills.set(button.id, fill);
      if (idle) idleFills.set(button.id, idle);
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
  return { peers, fills, idleFills };
}

export function changeSwitch(
  previous: readonly string[],
  id: string,
  peers: ReadonlySet<string>,
): readonly string[] {
  if (previous.includes(id)) return previous.filter((key) => key !== id);
  return [...previous.filter((key) => !peers.has(key)), id];
}
