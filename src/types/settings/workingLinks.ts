import type { CodeWindowLayout } from './coreTypes';
import type { NativeDraft } from './nativeDraft';

export const workingEffects = {
  on: '起動',
  off: '停止',
  exclusive: '排他（双方向）',
  disabled: '解除（連動なし）',
} as const;
export type WorkingEffect = keyof typeof workingEffects;
export type WorkingLink = Pick<
  NativeDraft['links'][number],
  'ref' | 'from' | 'to' | 'kind'
> & {
  effect: WorkingEffect;
};
export type WorkingChoice = {
  original: Exclude<WorkingEffect, 'disabled'>;
  options: readonly WorkingEffect[];
};

// Storage integrity only. The original must still be freshly matched by
// main, and the recording engine has to authorize each requested effect.
export function validWorkingLinks(
  layout: Pick<CodeWindowLayout, 'workingLinks' | 'nativeDraft'>,
) {
  const changes = layout.workingLinks;
  if (changes === undefined) return true;
  const raw = layout.nativeDraft?.links;
  if (
    !Array.isArray(changes) ||
    !changes.length ||
    !Array.isArray(raw) ||
    changes.length > raw.length ||
    layout.nativeDraft?.isReadOnly !== false
  )
    return false;
  if (raw.some((link) => !link || !Number.isSafeInteger(link.ref)))
    return false;
  const expected = new Map(raw.map((l) => [l.ref, l]));
  if (expected.size !== raw.length) return false;
  for (const change of changes) {
    if (
      !change ||
      typeof change !== 'object' ||
      Array.isArray(change) ||
      Object.keys(change).length !== 5 ||
      typeof change.effect !== 'string' ||
      !Object.prototype.hasOwnProperty.call(workingEffects, change.effect)
    )
      return false;
    const link = expected.get(change.ref);
    if (
      !link ||
      link.unresolved ||
      link.from === link.to ||
      link.from !== change.from ||
      link.to !== change.to ||
      link.kind !== change.kind ||
      ![0, 1, 2].includes(change.kind)
    )
      return false;
    expected.delete(change.ref);
  }
  return true;
}

export function editWorkingLink(
  layout: CodeWindowLayout,
  ref: number,
  choice: WorkingChoice,
  effect: WorkingEffect,
) {
  const link = layout.nativeDraft?.links.find((l) => l.ref === ref);
  if (
    !link ||
    !choice.options.includes(effect) ||
    !validWorkingLinks(layout) ||
    layout.nativeDraft?.isReadOnly !== false
  )
    return;
  const changes = (layout.workingLinks ?? []).filter((l) => l.ref !== ref);
  if (effect !== choice.original)
    changes.push({
      ref,
      from: link.from,
      to: link.to,
      kind: link.kind,
      effect,
    });
  const next = { ...layout };
  if (changes.length) next.workingLinks = changes;
  else delete next.workingLinks;
  return next;
}
