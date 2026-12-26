import { intersectingScenes, validInterval } from './temporalResults';
import type { TimelineData } from '../../../../../types/timeline/core';
import type { ReportSlice } from '../../../../../shared/codeWindowScript/reportSlice';
import type { resolveRecordingLayout } from './nativeRecordingEdges';
import { matchesCount, type CountResult } from './instanceCounts';

export type SliceResult = {
  filter: CountResult;
  items: TimelineData[];
  description: string;
  display: string;
  issue?: string;
};

function bounds(
  range: Exclude<ReportSlice['range'], { kind: 'overlap' }>,
  size: number,
): [number, number, string] {
  if (range.kind === 'firstLabel') {
    const scope = range.take === undefined ? '末尾まで' : range.take + '件';
    return [
      range.offset,
      range.take ?? size,
      range.offset +
        1 +
        '件目から' +
        scope +
        'で「' +
        range.label +
        '」が最初に現れる位置',
    ];
  }
  if (range.kind === 'index') {
    const i = range.index;
    return [
      i > 0 ? i - 1 : size + i,
      1,
      (i > 0 ? '先頭' : '末尾') + 'から' + Math.abs(i) + '件目の長さ',
    ];
  }
  return range.offset === -1
    ? [size - 1, 1, '最後の1件']
    : [
        range.offset,
        range.take,
        range.offset + '件を除いた先頭' + range.take + '件',
      ];
}

export function collectReportSlices(
  scripted: ReturnType<typeof resolveRecordingLayout>,
  timeline: readonly TimelineData[],
): SliceResult[] {
  if (!scripted.slices?.size) return [];
  const ordered = [...timeline].sort((a, b) => a.startTime - b.startTime);
  const invalid =
    ordered.some((x) => !Number.isFinite(x.startTime) || !x.id) ||
    new Set(ordered.map((x) => x.id)).size !== ordered.length;
  const results: SliceResult[] = [];
  const cache = new Map<string, TimelineData[]>();
  for (const button of scripted.layout?.buttons ?? []) {
    const program = scripted.slices.get(button.id);
    if (!program) continue;
    const { query, range } = program;
    const filter: CountResult = {
      buttonId: button.id,
      name:
        button.name.trim() || button.scriptIdentifier || '集計 ' + button.id,
      row: query.kind === 'row' ? query.row : undefined,
      labels: query.labels,
      count: 0,
      reportOnly: true,
    };
    const key = JSON.stringify(query);
    let candidates = cache.get(key);
    if (!candidates) {
      candidates =
        query.kind === 'all'
          ? ordered
          : ordered.filter((scene) => matchesCount(scene, filter));
      cache.set(key, candidates);
    }
    if (range.kind === 'overlap') {
      const other = ordered.filter((item) => matchesCount(item, range.other));
      const issue =
        invalid ||
        !candidates.every(validInterval) ||
        !other.every(validInterval)
          ? '場面の識別子と区間を確認してください'
          : undefined;
      const items = issue ? [] : intersectingScenes(candidates, other);
      const label = range.other.labels?.left;
      const description =
        '行「' +
        range.other.row +
        '」' +
        (label ? 'の「' + label + '」' : '') +
        'と重なる場面';
      filter.count = items.length;
      results.push({
        filter,
        items,
        description,
        display: issue ? '算出不可' : items.length + '件',
        issue,
      });
      continue;
    }
    const [start, take, description] = bounds(range, candidates.length);
    const end = start + take;
    const tie = (position: number) =>
      position > 0 &&
      position < candidates.length &&
      candidates[position - 1].startTime === candidates[position].startTime;
    let items = start < 0 ? [] : candidates.slice(start, end);
    let issue: string | undefined;
    if (invalid) issue = '場面の識別子または開始時刻を確認してください';
    else if (tie(start) || tie(end))
      issue = '開始時刻が同じ場面があり、対象を特定できません';
    let display = items.length + '件';
    if (range.kind === 'firstLabel') {
      const pos = items.findIndex((item) =>
        item.labels?.some((label) => label.name === range.label),
      );
      // Do not break ties by storage order. When two scenes at the
      // first match share a start, even the evidence ID can be ambiguous.
      if (pos >= 0 && (tie(start + pos) || tie(start + pos + 1)))
        issue = '最初の一致と同じ開始時刻の場面があります';
      if (!items.every(validInterval)) issue = '場面の区間を確認してください';
      display = String(pos + 1);
      items = pos < 0 ? [] : [items[pos]];
    }
    if (range.kind === 'index') {
      const clip = items[0];
      if (!clip) display = '該当なし';
      else {
        const seconds = clip.endTime - clip.startTime;
        if (!Number.isFinite(seconds) || seconds < 0)
          issue = '場面の長さを確認してください';
        else display = Number(seconds.toFixed(6)) + ' 秒';
      }
    }
    filter.count = issue ? 0 : items.length;
    results.push({
      filter,
      items: issue ? [] : items,
      description,
      display: issue ? '算出不可' : display,
      issue,
    });
  }
  return results;
}
