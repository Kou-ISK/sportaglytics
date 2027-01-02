import type { LabelReadout } from '../../../../../shared/codeWindowScript/labelReadout';
import { readLabelValue } from './reportLabelValue';
import { limitDescription, selectionSpan } from '../../../../../shared/codeWindowScript/selectionLimit';
import { matchesOpenGuard, timelineCountRequest } from '../../../../../shared/codeWindowScript/openOutput';
import { namedKey } from '../../../../../shared/timeline/namedCounts';
import type { OpenReport } from '../../../../../shared/timeline/openReport';
import { combine } from '../../../../../shared/codeWindowScript/reportNumbers';
import { durationSum, intersectingScenes, validInterval } from './temporalResults';
import type { TimelineData } from '../../../../../types/timeline/core';
import type { ReportSlice } from '../../../../../shared/codeWindowScript/reportSlice';
import type { resolveRecordingLayout } from './nativeRecordingEdges';
import { measureLabels } from './measureLabels';
import { matchesCount, rowPositions, type RowList, type CountResult } from './instanceCounts';

export type SliceResult = {
  summary?: true;
  numericOccurrences?: number;
  filter: CountResult;
  items: TimelineData[];
  description: string;
  display: string;
  issue?: string;
};

function bounds(
  range: Exclude<ReportSlice['range'], LabelReadout | { kind: 'afterEvent' | 'overlap' | 'open' | 'fromAll' | 'named' | 'filteredAll' }>,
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
  const span=selectionSpan(range,size);
  const description=range.offset===-1 && Math.abs(range.take)===1
    ? '最後の1件'
    : range.offset>=0 && range.take>0
      ? range.offset+'件を除いた先頭'+range.take+'件'
      : limitDescription(range);
  return span ? [span.start,span.end-span.start,description + (range.measure === 'seconds' ? 'の合計時間' : '')] : [-1,0,description];
}

export function collectReportSlices(
  scripted: ReturnType<typeof resolveRecordingLayout>,
  timeline: readonly TimelineData[],
  open?: OpenReport,
  rows?: RowList,
): SliceResult[] {
  if (!scripted.slices?.size) return [];
  const rowOrder = rowPositions(rows);
  const ordered = [...timeline].sort((a, b) => a.startTime - b.startTime);
  const invalid =
    ordered.some((x) => !Number.isFinite(x.startTime) || !x.id) ||
    new Set(ordered.map((x) => x.id)).size !== ordered.length;
  const results: SliceResult[] = [];
  const named = new Map(open?.named?.map(([q, count]) => [namedKey(q), count]));
  const totals = new Map(open?.rows);
  // Both sides of OVERLAP/UNIQUE use the same group/value validation.
  // A failed comparison set must never turn UNIQUE into the entire row.
  type Selection = { items: TimelineData[]; issue?: string };
  const cache = new Map<string, Selection>();
  const select = (query: ReportSlice['query']): Selection => {
    const key = JSON.stringify(query);
    const previous = cache.get(key);
    if (previous) return previous;
    let result: Selection;
    // Include empty rows. First appearance in the instance list is not
    // evidence of a row's position in the original timeline.
    if (query.rowPosition) {
      if (!rowOrder || ordered.some(item => !rowOrder.has(item.actionName))) {
        result = { items: [], issue: '元のタイムラインの行順を確認してください' };
      } else {
        const criteria = { ...query, rowOrder };
        result = { items: ordered.filter(item => matchesCount(item, criteria)) };
      }
    } else if (query.kind === 'row' && query.tally?.kind === 'intersection') {
      const rows = ordered.filter(item => item.actionName === query.row);
      const { evidence, issue } = measureLabels(rows, query.tally, true);
      result = { items: evidence, issue };
    } else {
      result = { items: query.kind === 'all' && !query.labels && !query.group && !query.times
        ? ordered
        : ordered.filter(item => matchesCount(item, query)) };
    }
    cache.set(key, result);
    return result;
  };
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
      ...(query.rowPosition && { rowPosition: query.rowPosition, rowOrder }),
      ...(query.times && { times: query.times }),
      ...(query.kind === 'row' && query.exclude && {exclude:true}),
      ...(query.group && { group: query.group }),
      ...(query.tally && { tally: query.tally }),
      count: 0,
      reportOnly: true,
    };
    if (range.kind === 'open' || ('whenOpen' in range && range.whenOpen)) {
      const matches = matchesOpenGuard(range, open?.names);
      if (matches === undefined) {
        results.push({filter, description:'タイムラインの確認', summary:true,
          display:'算出不可', items:[], issue:'開いている試合のタイムラインで確認してください'});
        continue;
      }
      if (!matches) continue;
    }
    if (range.kind === 'named' || range.kind === 'filteredAll') {
      const q = timelineCountRequest(range, open?.names);
      if (!q) {
        results.push({filter, description:range.kind === 'named' ? '指定タイムラインの条件' : '全タイムラインのラベル条件', summary:true,
          display:'算出不可', items:[], issue:'同じ試合のタイムライン名と件数（1〜16）を確認してください'});
        continue;
      }
      const count = named.get(namedKey(q));
      const description = q.timelines.map(n => '「' + n + '」').join('・') +
        ' · ' + q.row + (q.label ? ' · ' + q.label : '') +
        (q.pairs?.map(p => ' · ' + p.group + ' / ' + p.name).join('') ?? '');
      results.push({filter,description,display:count === undefined ? '算出不可' : count + '件',
        summary:true,items:[],issue:count === undefined
          ? (q.pairs ? '指定タイムラインと対象場面のラベルの重複を確認してください' :
            '指定したタイムラインを同じ試合で開いてください')
          : undefined});
      continue;
    }
    if (range.kind === 'open' || range.kind === 'fromAll') {
      const description = range.kind === 'open' ? 'タイムライン「' + range.name + '」'
        : '開いている全タイムライン' + (range.row ? ' · ' + range.row : '');
      const unavailable = !open;
      const display = unavailable ? '算出不可' : range.kind === 'open' ? range.output
        : (range.row ? totals.get(range.row) ?? 0 : open.total) + '件';
      results.push({filter,description,display,summary:true,items:[],
        issue:unavailable ? '開いている試合のタイムラインで確認してください' : undefined});
      continue;
    }
    // A missing or renamed exclusion must not turn into a full-game reel.
    if (range.kind === 'limit' && query.kind === 'row' && query.exclude &&
        (!rowOrder?.has(query.row) || ordered.some(item => !rowOrder.has(item.actionName)))) {
      results.push({filter, description: '除外行', display: '算出不可', items: [],
        issue: '元のタイムラインと除外行を確認してください'});
      continue;
    }
    const { items: candidates, issue: selectionIssue } = select(query);
    if (selectionIssue) {
      results.push({ filter, description: query.rowPosition ? '行番号' : 'ラベル条件', display: '算出不可',
        items: [], issue: selectionIssue });
      continue;
    }
    if (range.kind === 'labelNumber' || range.kind === 'numberCount' || range.kind === 'lastString' || range.kind === 'uniqueString') {
      // An invalid timestamp must not silently fall out of a time-filtered set.
      results.push(readLabelValue(filter, range, candidates, invalid ||
        (!!query.times && !ordered.every(validInterval))));
      continue;
    }
    if (range.kind === 'afterEvent') {
      const { items: markers } = select(range.anchor);
      const last = markers.at(-1);
      const start = last?.endTime;
      // Do not round an exclusive decimal endpoint up into the selection.
      const end = combine(start ?? 0, range.seconds, 'sum');
      const issue = !last
        ? '基準となる場面がありません'
        : invalid || !markers.every(validInterval) || !candidates.every(validInterval) ||
          last.endTime <= last.startTime || markers.at(-2)?.startTime === last.startTime ||
          !Number.isFinite(end) || end <= last.endTime
          ? '基準場面の順序と区間を確認してください'
          : undefined;
      const items = issue || start === undefined ? [] : candidates.filter(item =>
        item.startTime > start && item.endTime < end && item.endTime > item.startTime);
      filter.count = items.length;
      const description = '「' + range.anchor.row + '」の「' + range.anchor.labels?.left +
        '」の最終場面終了後 ' + range.seconds + '秒間（両端を除く）';
      results.push({filter, items, description, display:issue ? '算出不可' : items.length+'件', issue});
      continue;
    }
    if (range.kind === 'overlap') {
      const { items: other, issue: otherIssue } = select(range.other);
      const issue = otherIssue ?? (
        invalid ||
        !candidates.every(validInterval) ||
        !other.every(validInterval)
          ? '場面の識別子と区間を確認してください'
          : undefined);
      const common = issue ? [] : intersectingScenes(candidates, other);
      const matched = new Set(common);
      const items = !range.unique || issue ? common : candidates.filter(
        item => item.endTime > item.startTime && !matched.has(item),
      );
      const label = range.other.labels?.left;
      const qualifiers = range.other.tally?.kind === 'intersection'
        ? range.other.tally.pairs
        : range.other.group ? [{group: range.other.group.name, name: range.other.group.value}] : [];
      const description =
        '行「' +
        range.other.row +
        '」' +
        qualifiers.map(q => ' · ' + q.group + ' / ' + q.name).join('') +
        (label ? 'の「' + label + '」' : '') +
        (range.unique ? 'と重ならない場面' : 'と重なる場面');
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
    if (invalid || (query.times && !ordered.every(validInterval))) issue = '場面の識別子または開始時刻を確認してください';
    else if (range.kind==='limit' && start<0) issue='指定範囲の開始または終了を特定できません';
    else if (tie(start) || tie(end))
      issue = '開始時刻が同じ場面があり、対象を特定できません';
    let display = items.length + '件';
    if (range.kind === 'limit' && range.measure) {
      // Invalid times can exclude a scene before LIMIT is applied.
      if (!(query.times ? ordered : candidates).every(validInterval))
        issue = '場面の区間を確認してください';
      if (!issue && range.measure === 'seconds') {
        const total = durationSum();
        for (const item of items) total.add(item.startTime, item.endTime);
        const seconds = total.value();
        if (!Number.isFinite(seconds)) issue = '場面の長さを確認してください';
        else display = Number(seconds.toFixed(6)) + ' 秒';
      }
    }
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

// Only paired outputs explicitly admitted by the binding layer reach a
// canvas. Never promote OPEN, an ordinal or a single count to a movie.
export function collectMovieSlices(
  scripted: ReturnType<typeof resolveRecordingLayout>,
  timeline: readonly TimelineData[],
  buttonId?: string,
  rows?: RowList,
): SliceResult[] {
  if (!scripted.slices?.size) return [];
  const slices = new Map([...scripted.slices].filter(([id, slice]) =>
    slice.movie && (buttonId === undefined || id === buttonId)));
  if (!slices.size) return [];
  return collectReportSlices({ ...scripted, slices }, timeline, undefined, rows).map(result =>
    result.items.every(item => validInterval(item) && item.endTime > item.startTime)
      ? result
      : { ...result, items: [], issue: '再生する場面の区間を確認してください' });
}
