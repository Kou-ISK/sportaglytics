import {
  limitDescription,
  selectionSpan,
} from '../../../../../shared/codeWindowScript/selectionLimit';
import { groupNumber } from '../../../../../shared/codeWindowScript/labelCount';
import type { LabelReadout } from '../../../../../shared/codeWindowScript/labelReadout';
import type { TimelineData } from '../../../../../types/timeline/core';
import type { SliceResult } from './reportSlices';
import { validInterval } from './temporalResults';

export function readLabelValue(
  filter: SliceResult['filter'],
  range: LabelReadout,
  candidates: readonly TimelineData[],
  invalid: boolean,
): SliceResult {
  const reading =
    range.kind === 'labelNumber'
      ? range.position + '番目の場面の先頭の数値ラベル'
      : range.kind === 'lastString'
        ? (range.limit ? '選択場面の「' : '最後の場面の「') +
          range.group +
          '」の先頭ラベル'
        : range.kind === 'uniqueString'
          ? (range.where
              ? '「' +
                range.where.group +
                ' / ' +
                range.where.name +
                '」の場面の'
              : '') +
            '「' +
            range.group +
            '」の重複を除いた先頭ラベル'
          : (range.group ? '「' + range.group + '」の' : '') +
            '数値ラベルの延べ件数';
  const description = range.limit
    ? limitDescription(range.limit) + ' · ' + reading
    : reading;
  const reject = (issue: string): SliceResult => ({
    filter,
    description,
    issue,
    display: '算出不可',
    items: [],
  });
  if (invalid || !candidates.every(validInterval))
    return reject('場面のID・区間を確認してください');
  if (range.limit) {
    const span = selectionSpan(range.limit, candidates.length);
    if (!span) return reject('指定した場面範囲を特定できません');
    const tie = (n: number) =>
      n > 0 &&
      n < candidates.length &&
      candidates[n - 1].startTime === candidates[n].startTime;
    if (tie(span.start) || tie(span.end))
      return reject('同時刻の場面があり、指定した範囲を特定できません');
    candidates = candidates.slice(span.start, span.end);
  }
  const result = (display: string, items: TimelineData[]): SliceResult => ({
    filter: { ...filter, count: items.length },
    description,
    display,
    items,
  });
  if (range.kind === 'labelNumber') {
    const index = range.position - 1;
    const selected = candidates[index];
    if (!selected) return result('該当なし', []);
    if (
      [candidates[index - 1], candidates[index + 1]].some(
        (other) => other?.startTime === selected.startTime,
      )
    )
      return reject('同時刻の場面があり、指定した場面を特定できません');
    for (const label of selected.labels ?? []) {
      const value = groupNumber(label.name);
      if (value !== undefined) return result(String(value), [selected]);
      if (/\p{Number}/u.test(label.name))
        return reject('数値ラベルの書式を確認してください');
    }
    return result('該当なし', []);
  }
  if (range.kind === 'lastString') {
    const last = candidates.at(-1);
    if (!last) return result('該当なし', []);
    if (last.startTime === candidates.at(-2)?.startTime)
      return reject('同時刻の場面があり、最後の場面を特定できません');
    // Preserve label order within the selected scene. Never walk backwards
    // to a different scene when the requested group is absent.
    const first = last.labels?.find((l) => l.group === range.group);
    if (!first) return result('該当なし', []);
    if (!first.name.trim()) return reject('ラベル名を確認してください');
    return result(first.name, [last]);
  }
  const evidence: TimelineData[] = [];
  if (range.kind === 'uniqueString') {
    // First occurrence, alphabetic order and button order are not
    // interchangeable. Accept only a result independent of their order.
    let value: string | undefined;
    const where = range.where;
    for (const item of candidates) {
      if (
        where &&
        !item.labels?.some(
          (l) => l.group === where.group && l.name === where.name,
        )
      )
        continue;
      let seen = false;
      for (const label of item.labels ?? []) {
        if (label.group !== range.group) continue;
        if (!label.name.trim()) return reject('ラベル名を確認してください');
        if (value !== undefined && value !== label.name)
          return reject('複数の値があるため先頭のラベルを特定できません');
        value = label.name;
        seen = true;
      }
      if (seen) evidence.push(item);
    }
    return result(value ?? '該当なし', evidence);
  }
  let hits = 0;
  for (const item of candidates) {
    const before = hits;
    for (const label of item.labels ?? []) {
      if (range.group !== undefined && label.group !== range.group) continue;
      if (groupNumber(label.name) !== undefined) hits++;
      else if (/\p{Number}/u.test(label.name)) {
        // Unknown locale, sign, precision or a number embedded in text.
        // A partial count would look complete.
        return reject('数値ラベルの書式を確認してください');
      }
    }
    if (hits !== before) evidence.push(item);
  }
  return { ...result(hits + '件', evidence), numericOccurrences: hits };
}
