// Saved synchronization arrays are indexed by playback order, not file order.
export function angleOrder<T extends { id: string; role?: unknown }>(
  angles: T[],
  primaryId: unknown,
  secondaryId: unknown,
): T[] {
  const primary =
    angles.find((a) => a.id === primaryId) ??
    angles.find((a) => a.role === 'primary') ??
    angles[0];
  if (!primary) return [];
  const others = angles.filter((a) => a.id !== primary.id);
  const secondary =
    others.find((a) => a.id === secondaryId) ??
    others.find((a) => a.role === 'secondary') ??
    others[0];
  return secondary
    ? [primary, secondary, ...others.filter((a) => a.id !== secondary.id)]
    : [primary];
}
