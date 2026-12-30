import type { TimelineData } from '../../../../../types/timeline/core';
import { scopedScenes, type ChartSource } from './aggregateChart';
import type { resolveRecordingLayout } from './nativeRecordingEdges';
import { filterEvidence } from './reportFilters';
import { matchesCount } from './instanceCounts';
import { collectReportSlices } from './reportSlices';

type Scripted = ReturnType<typeof resolveRecordingLayout>;
export function selectablePrograms(scripted: Scripted) {
  return (scripted.layout?.buttons ?? []).filter(({ id }) => {
    const kind = scripted.slices?.get(id)?.range.kind;
    return (
      scripted.filters?.has(id) ||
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

type Result = {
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
  );
  if (!result || result.issue || result.summary) return;
  return result;
}
