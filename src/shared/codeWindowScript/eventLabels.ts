// Distinguish a missing pair from an ambiguous positive match. The latter
// invalidates the result set, so playback cannot select a different subset.
export function intersectionMatch(
  labels: readonly { group?: string; name: string }[] | undefined,
  pairs: readonly { group: string; name: string }[],
): boolean | undefined {
  const counts = pairs.map(({ group, name }) =>
    labels?.filter(l => l.group === group && l.name === name).length ?? 0);
  if (counts.some(n => !n)) return false;
  if (counts.every(n => n === 1)) return true;
}
