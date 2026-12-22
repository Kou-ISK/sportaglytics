import type { CodeWindowLayout } from './coreTypes';

// A new, explicit local operation. Legacy "activate" copies an interval
// on completion. Neither a raw native number nor an old link opts in.
export function independentStarts(
  layout: CodeWindowLayout,
  source: string,
): string[] | null {
  const links = layout.buttonLinks ?? [];
  const targets = links
    .filter((l) => l.type === 'start' && l.fromButtonId === source)
    .map((l) => l.toButtonId);
  if (!targets.length) return [];
  const ids = new Set([source, ...targets]);
  if (ids.size !== targets.length + 1) return null;
  const found = new Set<string>();
  for (const b of layout.buttons) {
    if (!ids.has(b.id)) continue;
    if (
      !b.id ||
      found.has(b.id) ||
      b.type !== 'action' ||
      b.nativeOrigin ||
      b.scriptSource?.trim() ||
      b.copiedRecordingKey ||
      b.copiedShortcutEvent ||
      [b.leadTimeSeconds, b.lagTimeSeconds].some(
        (seconds) =>
          seconds !== undefined && (!Number.isFinite(seconds) || seconds < 0),
      ) ||
      (b.extendOnRepeat !== undefined &&
        typeof b.extendOnRepeat !== 'boolean') ||
      (b.recordingMode !== undefined &&
        (b.id === source ||
          b.recordingMode !== 'single-click' ||
          !b.lagTimeSeconds))
    )
      return null;
    found.add(b.id);
  }
  if (found.size !== ids.size) return null;
  // Only direct starts. An independent incoming stop and an ID-restricted
  // label are safe. Do not invent priorities for chains or mixed effects.
  for (const link of links) {
    const { fromButtonId: a, toButtonId: b, type } = link;
    if (!ids.has(a) && !ids.has(b)) continue;
    if (type === 'start' && a === source) continue;
    if (
      type === 'deactivate' &&
      !ids.has(a) &&
      layout.buttons.some(
        (btn) => btn.id === a && btn.type === 'action' && !btn.nativeOrigin,
      )
    )
      continue;
    if (
      type === 'exclusive' &&
      layout.buttons.some(
        (btn) =>
          btn.id === (ids.has(a) ? b : a) &&
          btn.type === 'label' &&
          btn.labelTargetMode === 'linked' &&
          !btn.nativeOrigin,
      )
    )
      continue;
    return null;
  }
  return targets;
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
