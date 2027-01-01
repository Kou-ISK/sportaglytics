import { localLabel, plainCode, isolatedKeyedPair } from './independentStarts';
import type {
  ButtonLink,
  CodeWindowButton,
  CodeWindowLayout,
} from './coreTypes';

export type TransitionEffect = 'label-before' | 'label-after';

export function isTransitionEffect(type: unknown): type is TransitionEffect {
  return type === 'label-before' || type === 'label-after';
}

export function localTransitionLabel(button: CodeWindowButton): boolean {
  return (
    button.type === 'label' &&
    !button.nativeOrigin &&
    !button.copiedRecordingKey &&
    !button.copiedShortcutEvent &&
    button.labelTargetMode === undefined
  );
}

// Explicit STCW links only. Keep interval copies, marker starts and unknown
// archive semantics out of this transaction. No implicit ordering of writers.
export function validTransitionLabels(layout: CodeWindowLayout): boolean {
  const links = layout.buttonLinks ?? [];
  if (!links.some((l) => isTransitionEffect(l.type))) return true;
  const buttons = new Map(layout.buttons.map((b) => [b.id, b]));
  if (buttons.size !== layout.buttons.length) return false;
  const codes = new Set<string>();
  const closing = new Set<string>();
  const labels = new Set<string>();
  const groups = new Set<string>();
  const ids = new Set<string>();
  for (const link of links) {
    if (!link.id || ids.has(link.id)) return false;
    ids.add(link.id);
    if (!isTransitionEffect(link.type)) continue;
    const from = buttons.get(link.fromButtonId);
    const label = buttons.get(link.toButtonId);
    if (
      !from ||
      !label ||
      !(
        (plainCode(from) && localTransitionLabel(label)) ||
        (link.type === 'label-after' &&
          isolatedKeyedPair(layout, from, label, true))
      ) ||
      !label.name.trim() ||
      typeof label.labelValue !== 'string' ||
      !label.labelValue.trim()
    )
      return false;
    if (label.scriptSource?.trim()) {
      const id = /^RENAME[ \t]+#"([\w-]+)"$/i.exec(
        label.scriptSource.trim(),
      )?.[1];
      if (
        !id ||
        from.scriptIdentifier !== id ||
        layout.buttons.filter((b) => b.scriptIdentifier === id).length !== 1
      )
        return false;
    }
    const key = JSON.stringify([from.id, link.type, label.name]);
    if (groups.has(key)) return false;
    groups.add(key);
    if (link.type === 'label-before') closing.add(from.id);
    codes.add(from.id);
    labels.add(label.id);
  }
  for (const { fromButtonId: a, toButtonId: b, type } of links) {
    if (isTransitionEffect(type)) continue;
    if (labels.has(a) || labels.has(b)) return false;
    if (!codes.has(a) && !codes.has(b)) continue;
    // Only an opening label on a receiver. A closing label needs a
    // distinct, unambiguous handoff, not a side effect of a start group.
    if (
      type === 'start' &&
      !codes.has(a) &&
      !closing.has(b) &&
      plainCode(buttons.get(a)) &&
      plainCode(buttons.get(b))
    )
      continue;
    // A scoped label restriction is not a Code switch. Accept either
    // drawn direction for the restriction, but only Label -> Code for stop.
    if (
      ((type === 'deactivate' || type === 'exclusive') &&
        codes.has(b) &&
        !closing.has(b) &&
        localLabel(buttons.get(a), 'linked')) ||
      (type === 'exclusive' &&
        codes.has(a) &&
        !closing.has(a) &&
        localLabel(buttons.get(b), 'linked'))
    )
      continue;
    if (
      a === b ||
      (type !== 'exclusive' && type !== 'deactivate') ||
      !plainCode(buttons.get(a)) ||
      !plainCode(buttons.get(b))
    )
      return false;
  }
  return true;
}

export function transitionLinks(
  layout: CodeWindowLayout,
  id: string,
): ButtonLink[] {
  return (layout.buttonLinks ?? []).filter(
    (l) => l.fromButtonId === id && isTransitionEffect(l.type),
  );
}
