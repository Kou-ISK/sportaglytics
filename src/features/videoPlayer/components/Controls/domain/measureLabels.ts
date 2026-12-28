import { selectionSpan } from '../../../../../shared/codeWindowScript/selectionLimit';
import { intersectionMatch } from '../../../../../shared/codeWindowScript/eventLabels';
import type { LabelMeasure } from '../../../../../shared/codeWindowScript/labelCount';
import type { TimelineData } from '../../../../../types/timeline/core';
import { groupNumber } from '../../../../../shared/codeWindowScript/labelCount';

export type Scene = Pick<TimelineData, 'actionName'> &
  Partial<Pick<TimelineData, 'labels' | 'startTime' | 'endTime'>>;

type Result<T> = {
  count: number;
  occurrences?: number;
  issue?: string;
  evidence: T[];
};

// A LIMIT bounds scenes BEFORE labels are read. Duplicate labels increase the
// output but a clip is sent to the movie/playlist at most once.
export function measureLabels<T extends Scene>(
  scenes: readonly T[],
  tally: LabelMeasure,
  includeEvidence = false,
): Result<T> {
  const invalid = (issue: string): Result<T> => ({
    issue,
    count: 0,
    evidence: [],
  });
  let candidates = scenes;
  if (tally.kind === 'occurrences' && tally.limit) {
    if (scenes.some((s) => !Number.isFinite(s.startTime)))
      return invalid('場面の開始時刻を確認してください');
    const sorted = [...scenes].sort((a, b) => a.startTime! - b.startTime!);
    const span = selectionSpan(tally.limit,sorted.length);
    if (!span) return invalid('指定範囲の開始または終了を特定できません');
    const tied = (i: number) =>
      i > 0 &&
      i < sorted.length &&
      sorted[i - 1].startTime === sorted[i].startTime;
    if (tied(span.start) || tied(span.end))
      return invalid('開始時刻が同じ場面があり、対象を特定できません');
    candidates = sorted.slice(span.start, span.end);
  }
  let count = 0;
  let occurrences = 0;
  const evidence: T[] = [];
  for (const item of candidates) {
    const labels = item.labels ?? [];
    if (tally.kind === 'numeric') {
      const values = labels.filter((l) => l.group === tally.group);
      if (!values.length) continue;
      const literal = values[0].name;
      const n = groupNumber(literal);
      if (values.length !== 1 || n === undefined)
        return invalid('グループ内の値を一つの数値に特定できません');
      if (
        !tally.tests.every(({ comparison, value }) => {
          switch (comparison) {
            case '>':
              return n > value;
            case '>=':
              return n >= value;
            case '<':
              return n < value;
            case '<=':
              return n <= value;
          }
        })
      )
        continue;
    } else if (tally.kind === 'intersection') {
      const match = intersectionMatch(labels, tally.pairs);
      if (match === false) continue;
      if (match === undefined)
        return invalid('同じ場面で条件に一致するラベルが重複しています');
    } else if (tally.kind === 'pair') {
      if (
        !labels.some(
          (l) =>
            l.group === tally.group && (!tally.name || l.name === tally.name),
        )
      )
        continue;
    } else {
      const hits = labels.reduce(
        (n, label) => n + Number(
          (!tally.group || label.group === tally.group) &&
          (!tally.name || label.name === tally.name),
        ),
        0,
      );
      if (!hits) continue;
      occurrences += hits;
    }
    count++;
    if (includeEvidence) evidence.push(item);
  }
  return {
    count,
    evidence,
    ...(tally.kind === 'occurrences' && { occurrences }),
  };
}

// Each matching label contributes, including duplicates in one clip. The
// numerator can exceed the number of clips; do not clip the result to 100%.
export function labelPercent(hits: number, base: number): string {
  if (!Number.isSafeInteger(hits) || hits < 0 || !Number.isSafeInteger(base) || base < 0)
    return '算出不可';
  if (base === 0) return '分母なし';
  // Round the exact fraction once (e.g. 29/200 is exactly 14.5%).
  const divisor = BigInt(base);
  const result = (BigInt(hits) * BigInt(100) + divisor / BigInt(2)) / divisor;
  return String(result) + '%';
}
