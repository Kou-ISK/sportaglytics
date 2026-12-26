import type { TimelineData } from '../../../../../types/timeline/core';

export function validInterval(row: TimelineData): boolean {
  return (
    Number.isFinite(row.startTime) &&
    row.startTime >= 0 &&
    Number.isFinite(row.endTime) &&
    row.endTime >= row.startTime
  );
}

// Keep decimal endpoints exact when they can be expressed as whole
// microseconds. Do not quantize source data with finer precision.
export function durationSum() {
  let ticks = 0;
  let remainder = 0;
  function micros(time: number) {
    const scaled = Math.round(time * 1e6);
    return Number.isSafeInteger(scaled) && scaled / 1e6 === time
      ? scaled
      : undefined;
  }
  return {
    add(start: number, end: number) {
      const a = micros(start);
      const b = micros(end);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start)
        remainder = NaN;
      else if (
        a !== undefined &&
        b !== undefined &&
        Number.isSafeInteger(ticks + (b - a))
      )
        ticks += b - a;
      else remainder += end - start;
    },
    value: () => ticks / 1e6 + remainder,
  };
}

// One sorted timeline. Only the second latest end determines when the
// coverage falls below two. Triple overlaps contribute once, touching
// endpoints contribute nothing. Do not modify the source scene order.
export function simultaneousSeconds(scenes: readonly TimelineData[]): number {
  let last = 0;
  let second = 0;
  let previous = 0;
  const total = durationSum();
  for (const row of [...scenes].sort((a, b) => a.startTime - b.startTime)) {
    if (!validInterval(row)) return NaN;
    if (second > previous) total.add(previous, Math.min(row.startTime, second));
    previous = row.startTime;
    second = Math.max(second, Math.min(last, row.endTime));
    last = Math.max(last, row.endTime);
  }
  if (second > previous) total.add(previous, second);
  return total.value();
}

// For a pair of distinct rows the output is explicitly scoped to one
// side. Each selected scene contributes once, even with several matches.
export function intersectingScenes(
  selected: TimelineData[],
  other: TimelineData[],
): TimelineData[] {
  let i = 0;
  return selected.filter((scene) => {
    if (scene.startTime === scene.endTime) return false;
    while (
      i < other.length &&
      (other[i].endTime <= scene.startTime ||
        other[i].startTime === other[i].endTime)
    )
      i++;
    return i < other.length && other[i].startTime < scene.endTime;
  });
}
