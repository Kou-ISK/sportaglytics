// Hudl LIMIT / LABELS IN: the first operand is an offset. A negative
// second operand names an inclusive end position, not a negative length.
// The two are relative to the filtered set, never the whole timeline.
export type SelectionLimit = { offset: number; take: number };

export function selectionLimit(
  first: string,
  second?: string,
): SelectionLimit | undefined {
  const offset = second === undefined ? 0 : Number(first);
  const take = Number(second ?? first);
  if (
    !Number.isSafeInteger(offset) ||
    offset === Number.MAX_SAFE_INTEGER ||
    Object.is(offset, -0) ||
    !Number.isSafeInteger(take) ||
    !take ||
    (second === undefined && take < 0) ||
    (offset < 0 && take < 0 && offset > take) ||
    (take > 0 && !Number.isSafeInteger(Math.max(0, offset) + take))
  )
    return;
  return { offset, take };
}

export function selectionSpan({ offset, take }: SelectionLimit, size: number) {
  const start = offset < 0 ? size + offset : offset;
  const end =
    take < 0
      ? size + take + 1
      : start + Math.min(take, Math.max(0, size - start));
  // Never pass a still-negative position to Array.slice, where it would
  // wrap a second time. Insufficient or reversed endpoints are not clips.
  if (!size || start >= size) return { start: size, end: size };
  if (start < 0 || end < start) return;
  return { start, end };
}
export function limitDescription({ offset, take }: SelectionLimit) {
  const from =
    offset < 0
      ? '末尾から' + -offset + '件目'
      : '先頭から' + (offset + 1) + '件目';
  const to = take < 0 ? '末尾から' + -take + '件目まで' : take + '件';
  return from + 'から' + to;
}
