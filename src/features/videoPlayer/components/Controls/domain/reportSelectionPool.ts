import {
  matchesNamedLabels,
  validNamedCount,
} from '../../../../../shared/timeline/namedCounts';
import type { OpenOutput } from '../../../../../shared/codeWindowScript/openOutput';
import type { TimelineData } from '../../../../../types/timeline/core';
import { scopedScenes, type ChartSource } from './aggregateChart';
import type { resolveRecordingLayout } from './nativeRecordingEdges';
import { filterEvidence } from './reportFilters';
import { matchesCount } from './instanceCounts';
import { collectReportSlices } from './reportSlices';

type Scripted = ReturnType<typeof resolveRecordingLayout>;
export function hasPackageCount(scripted: Scripted) {
  return scripted.layout?.buttons.some(({ id }) =>
    isPackageCount(scripted.slices?.get(id)?.range),
  );
}

export function selectablePrograms(scripted: Scripted) {
  return (scripted.layout?.buttons ?? []).filter(({ id }) => {
    const range = scripted.slices?.get(id)?.range;
    const kind = range?.kind;
    return (
      scripted.filters?.has(id) ||
      isPackageCount(range) ||
      kind === 'overlap' ||
      kind === 'limit' ||
      kind === 'afterEvent' ||
      kind === 'firstLabel' ||
      kind === 'lastString' ||
      kind === 'uniqueString' ||
      kind === 'labelNumber' ||
      kind === 'numberCount' ||
      kind === 'index'
    );
  });
}

type From = Exclude<OpenOutput, { kind: 'open' }>;

// A selected package is NOT an open timeline. Neither a positive nor
// a negative OPEN guard may consult this list.
function isPackageCount(range?: {
  kind: string;
  whenOpen?: string;
}): range is From {
  return (
    !!range &&
    (range.kind === 'fromAll' ||
      range.kind === 'named' ||
      range.kind === 'filteredAll') &&
    range.whenOpen === undefined
  );
}

type Result = {
  excluded?: true;
  display: string;
  description: string;
  items: TimelineData[];
  movie?: TimelineData[];
  occurrences?: number;
  numericOccurrences?: number;
};

// The operands of a temporal operation share ONE document. Even two
// timelines in the same package can have different events and order.
export function selectionForSource(
  scripted: Scripted,
  buttonId: string,
  choice: string,
  source: ChartSource,
): Result | undefined {
  const scenes = scopedScenes(source);
  if (!scenes) return;
  const hasRow = (name: string) =>
    source.t.document.rows.some((row) => row.name === name) ||
    scenes.some((item) => item.actionName === name);
  const filter = scripted.filters?.get(buttonId);
  if (filter) {
    if (!hasRow(filter.row)) return;
    const result = filterEvidence(buttonId, filter, choice, scenes);
    if (!result) return;
    return {
      description: filter.row + ' · ' + result.row.name,
      display:
        result.occurrences +
        '回 / ' +
        result.row.count +
        '件 · 全行 ' +
        result.movie.count +
        '件',
      occurrences: result.occurrences,
      items: scenes.filter((item) => matchesCount(item, result.row)),
      movie: scenes.filter((item) => matchesCount(item, result.movie)),
    };
  }
  const slice = scripted.slices?.get(buttonId);
  if (!slice) return;
  const { query, range } = slice;
  if (
    (query.kind === 'row' && !hasRow(query.row)) ||
    (range.kind === 'overlap' && !hasRow(range.other.row)) ||
    (range.kind === 'afterEvent' && !hasRow(range.anchor.row))
  )
    return;
  const [result] = collectReportSlices(
    { ...scripted, slices: new Map([[buttonId, slice]]) },
    scenes,
    undefined,
    source.t.document.rows,
  );
  if (!result || result.issue || result.summary) return;
  return result;
}

// Match each package independently. Team alignment can copy the package
// wrapper but always retains the original timelines array and its members.
// An omitted slot must stay empty, never shift the following playback IDs.
function fromSources(
  range: From,
  options: ChartSource[],
): Result[] | undefined {
  const selection =
    range.kind === 'named'
      ? range.request
      : range.kind === 'filteredAll'
        ? range.selection
        : undefined;
  const requested =
    range.kind === 'named' ? range.request.timelines : undefined;
  const row = range.kind === 'fromAll' ? range.row : selection?.row;
  const groups = new Map<
    ChartSource['pkg']['timelines'],
    Set<ChartSource['t']>
  >();
  for (const { pkg, t } of options) {
    const selected = groups.get(pkg.timelines) ?? new Set();
    if (!pkg.timelines.includes(t) || selected.has(t)) return;
    selected.add(t);
    groups.set(pkg.timelines, selected);
  }
  for (const [timelines, selected] of groups) {
    const names = timelines.map((t) => t.name);
    if (
      !names.length ||
      new Set(names).size !== names.length ||
      names.some((n) => !n.trim() || n !== n.trim())
    )
      return;
    const required = requested ?? names;
    if (selection && !validNamedCount({ ...selection, timelines: required }))
      return;
    const allowed = new Set([...selected].map((t) => t.name));
    if (!required.every((n) => allowed.has(n))) return;
  }
  const description = [
    requested
      ? requested.map((n) => '「' + n + '」').join('・')
      : '各試合の全タイムライン',
    row,
    selection?.label,
    ...(selection?.pairs?.map((p) => p.group + ' / ' + p.name) ?? []),
  ]
    .filter(Boolean)
    .join(' · ');
  const results: Result[] = [];
  for (const source of options) {
    if (requested && !requested.includes(source.t.name)) {
      results.push({
        description,
        display: '対象外',
        excluded: true,
        items: [],
      });
      continue;
    }
    const scenes = scopedScenes(source);
    if (!scenes) return;
    const items: TimelineData[] = [];
    for (const item of scenes) {
      if (row !== undefined && item.actionName !== row) continue;
      const match = !selection || matchesNamedLabels(item, selection);
      if (match === undefined) return;
      if (match) items.push(item);
    }
    results.push({ description, items, display: items.length + '件' });
  }
  return results;
}

export function selectionsForSources(
  scripted: Scripted,
  buttonId: string,
  choice: string,
  options: ChartSource[],
) {
  const range = scripted.slices?.get(buttonId)?.range;
  if (isPackageCount(range)) return fromSources(range, options);
  return options.map((source) =>
    selectionForSource(scripted, buttonId, choice, source),
  );
}
