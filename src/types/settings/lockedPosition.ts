import { positionLocked } from './workingAppearance';
import type { CodeWindowLayout } from './coreTypes';

/** A position lock only pins the anchored point, not the size or the title. */
export function preserveLockedPositions(
  previous: CodeWindowLayout | null | undefined,
  next: CodeWindowLayout,
) {
  if (!previous || previous.id !== next.id) return next;
  const locked = new Map(
    previous.buttons
      .filter(positionLocked)
      .map((b) => [b.id, b]),
  );
  if (!locked.size) return next;
  let changed = false;
  const buttons = next.buttons.map((button) => {
    const prior = locked.get(button.id);
    if (!prior || (prior.x === button.x && prior.y === button.y)) return button;
    changed = true;
    return { ...button, x: prior.x, y: prior.y };
  });
  return changed ? { ...next, buttons } : next;
}
