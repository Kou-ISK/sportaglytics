import type {
  ButtonLink,
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../types/settings/coreTypes';
import { validIndependentStarts } from '../../../../types/settings/independentStarts';
import {
  addLayoutLink,
  duplicateStartName,
} from './hooks/freeCanvasDragOperations';

export const editableEffects = {
  start: '起動',
  deactivate: '停止',
  exclusive: '排他',
};
export type EditableEffect = keyof typeof editableEffects;

export function describeLocalLink(
  link: ButtonLink,
  from: CodeWindowButton,
  to: CodeWindowButton,
): string {
  const caption = (b: CodeWindowButton) =>
    [b.name, b.type === 'label' && b.labelValue].filter(Boolean).join(' / ') ||
    '（無題）';
  const label =
    link.type === 'activate'
      ? '旧設定 activate'
      : link.type === 'sequence'
        ? '旧設定 sequence'
        : editableEffects[link.type];
  return (
    label +
    '・' +
    caption(from) +
    (link.type === 'exclusive' ? ' ↔ ' : ' → ') +
    caption(to)
  );
}

function ordinaryCode(b: CodeWindowButton) {
  return (
    b.type === 'action' &&
    !b.nativeOrigin &&
    !b.copiedRecordingKey &&
    !b.copiedShortcutEvent
  );
}

export function inspectorCodes(layout: CodeWindowLayout) {
  const seen = new Set<string>();
  const codes = new Map<string, CodeWindowButton>();
  for (const b of layout.buttons) {
    if (!b.id || seen.has(b.id)) codes.delete(b.id);
    else if (ordinaryCode(b)) codes.set(b.id, b);
    seen.add(b.id);
  }
  return codes;
}

// Only edit an explicit local code pair. Never promote an archive ref,
// a legacy interval-copy link or an ID copied from a different layout.
export function editCodePair(
  layout: CodeWindowLayout,
  from: CodeWindowButton,
  to: CodeWindowButton,
  effect: EditableEffect | null,
  existing?: ButtonLink,
): CodeWindowLayout | null {
  const codes = inspectorCodes(layout);
  if (
    layout.nativeDraft?.isReadOnly ||
    from === to ||
    codes.get(from.id) !== from ||
    codes.get(to.id) !== to
  )
    return null;
  if (effect === 'start' && duplicateStartName(layout, from.id, to.id))
    return null;
  if (!existing)
    return (
      effect &&
      addLayoutLink({
        layout,
        fromButtonId: from.id,
        toButtonId: to.id,
        linkType: effect,
      })
    );
  const links = layout.buttonLinks;
  if (
    !links?.includes(existing) ||
    existing.fromButtonId !== from.id ||
    existing.toButtonId !== to.id ||
    existing.type === 'activate' ||
    existing.type === 'sequence' ||
    existing.type === effect ||
    links.some(
      (l) =>
        l !== existing &&
        (l.id === existing.id ||
          ([from.id, to.id].includes(l.fromButtonId) &&
            [from.id, to.id].includes(l.toButtonId))),
    )
  )
    return null;
  // Keep identity and order. Removing a stop or changing its role can
  // invalidate other independent starts, so validate the whole result.
  const next = {
    ...layout,
    buttonLinks: effect
      ? links.map((l) => (l === existing ? { ...l, type: effect } : l))
      : links.filter((l) => l !== existing),
  };
  return validIndependentStarts(next) ? next : null;
}
