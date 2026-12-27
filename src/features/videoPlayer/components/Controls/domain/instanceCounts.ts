import { intersectionMatch } from '../../../../../shared/codeWindowScript/eventLabels';
import { measureLabels, type Scene } from './measureLabels';
import type { LabelMeasure } from '../../../../../shared/codeWindowScript/labelCount';
import type { TeamContext } from '../../../../../utils/teamPlaceholder';
import type { ButtonCount } from '../../../../../types/ipc/codingPanelWindow';
import type {
  GroupCondition,
  InstanceCount,
  LabelCondition,
  TimeCondition,
} from '../../../../../shared/codeWindowScript/instanceCount';
import type { resolveRecordingLayout } from './nativeRecordingEdges';
import { runtimeButtonName } from './runtimeButtonName';

export type RowList = readonly { name: string }[];
export function rowPositions(rows?: RowList) {
  if (!rows?.length) return;
  const order = new Map<string, number>();
  for (const { name } of rows) {
    if (!name.trim() || order.has(name)) return;
    order.set(name, order.size + 1);
  }
  return order;
}
type Filter = {
  tally?: LabelMeasure;
  rowPosition?: InstanceCount['rowPosition'];
  rowOrder?: ReadonlyMap<string, number>;
  row?: string;
  exclude?: boolean;
  labels?: LabelCondition;
  group?: GroupCondition;
  times?: TimeCondition[];
};
export type CountResult = Filter & {
  buttonId: string;
  name: string;
  count: number;
  reportOnly?: boolean;
  displayOnly?: true;
  authoredMovie?: boolean;
  archivePreview?: boolean;
  /** Explicit all-row movie, kept separate from the row count evidence. */
  movieSelection?: Pick<CountResult,'name'|'buttonId'|'count'|'labels'>;
  authoredEvent?: boolean;
  occurrences?: number;
  labelRateBase?: number;
  issue?: string;
  outputColor?: string;
  comparison?: { name: string; count: number };
};

function timeMatches(
  scene: Scene,
  { field, comparison, seconds }: TimeCondition,
): boolean {
  // TIME is the span of this instance, not a timestamp on the movie.
  const value = field === 'duration'
    ? scene.startTime !== undefined && scene.endTime !== undefined &&
      scene.startTime >= 0 && scene.endTime >= scene.startTime
      ? scene.endTime - scene.startTime
      : undefined
    : scene[field];
  if (value === undefined || !Number.isFinite(value)) return false;
  // Subtracting timestamps can introduce error at the magnitude of
  // the source timestamps, even for a short duration.
  const error = field === 'duration'
    ? Number.EPSILON * Math.max(Math.abs(scene.startTime ?? 0), Math.abs(scene.endTime ?? 0), seconds)
    : 0;
  const actual = Math.abs(value - seconds) <= error ? seconds : value;
  switch (comparison) {
    case '<':
      return actual < seconds;
    case '>':
      return actual > seconds;
    case '<=':
      return actual <= seconds;
    case '>=':
      return actual >= seconds;
    case '=':
      return actual === seconds;
  }
}

/** Both the count and explicit Report actions use this exact predicate.
 * Each scene is one result even if several of its labels match. */
export function matchesCount(scene: Scene, filter: Filter): boolean {
  if (filter.rowPosition) {
    const index = filter.rowOrder?.get(scene.actionName);
    if (index === undefined) return false;
    const { comparison, position } = filter.rowPosition;
    switch (comparison) {
      case '=':
        if (index !== position) return false;
        break;
      case '!=':
        if (index === position) return false;
        break;
      case '<':
        if (index >= position) return false;
        break;
      case '<=':
        if (index > position) return false;
        break;
      case '>':
        if (index <= position) return false;
        break;
      case '>=':
        if (index < position) return false;
        break;
      default:
        return false;
    }
  }
  if (
    filter.row !== undefined &&
    (scene.actionName === filter.row) === Boolean(filter.exclude)
  )
    return false;
  if (filter.times && !filter.times.every((test) => timeMatches(scene, test)))
    return false;
  if (filter.tally?.kind === 'intersection' &&
      !intersectionMatch(scene.labels, filter.tally.pairs)) return false;
  const group = filter.group;
  if (group) {
    const present =
      scene.labels?.some((label) => label.group === group.name &&
        (group.value === undefined || label.name === group.value)) ?? false;
    if (present === group.absent) return false;
  }
  const condition = filter.labels;
  if (!condition) return true;
  const has = (value: string): boolean =>
    !!scene.labels?.some((label) => label.name === value);
  if (!condition.operator) {
    if (!condition.frequency) return has(condition.left);
    const { comparison, times, requires } = condition.frequency;
    if (requires && !has(requires)) return false;
    let matches = 0;
    for (const label of scene.labels ?? []) {
      if (label.name === condition.left) matches++;
    }
    if (comparison === '<') return matches < times;
    if (comparison === '>=') return matches >= times;
    return matches === times;
  }
  if (condition.operator === 'not') return !has(condition.left);
  if (condition.operator === 'and not')
    return has(condition.left) && !has(condition.right) && !condition.more?.some(has);
  if (condition.operator === 'or')
    return (
      has(condition.left) || has(condition.right) || !!condition.more?.some(has)
    );
  return (
    has(condition.left) &&
    has(condition.right) &&
    (condition.more?.every(has) ?? true)
  );
}

/** Retain the fast path for unfiltered counts. Index rows lazily for
 * per-row filters. Repeated identical queries share one pass per snapshot. */
export function collectInstanceCounts(
  scripted: ReturnType<typeof resolveRecordingLayout>,
  timeline: readonly Scene[],
  context: TeamContext,
  includeReport: boolean | 'canvas' = false,
  timelineRows?: RowList,
): CountResult[] {
  const rowOrder = rowPositions(timelineRows);
  const results: CountResult[] = [];
  const cache = new Map<string, number>();
  const labelTotals = new Map<
    string,
    Pick<CountResult, 'count' | 'occurrences' | 'issue'>
  >();
  let rows: Map<string, Scene[]> | undefined;
  for (const button of scripted.layout?.buttons ?? []) {
    const status = scripted.statuses.get(button.id);
    const archivePreview = scripted.clipPreviews?.has(button.id);
    const movie = button.type === 'movie' && !button.nativeOrigin;
    const event = button.type === 'inactive' && !button.nativeOrigin;
    const report = scripted.reportOnly?.get(button.id);
    const selection =
      includeReport === true || (includeReport === 'canvas' && (movie || archivePreview || event || report?.displayOnly))
        ? report
        : undefined;
    const query =
      selection ??
      (status?.status === 'resolved' && !scripted.unavailable.has(button.id)
        ? status.effects.instanceCount
        : undefined);
    if (!query || (query.rowPosition && !rowOrder)) continue;
    const name = runtimeButtonName(button, context);
    if (includeReport === true && query.kind === 'self' && !button.nativeOrigin &&
      ((!context.team1Name.trim() && (/^Team1\s/.test(button.name) || button.name.includes('${Team1}'))) ||
       (!context.team2Name.trim() && (/^Team2\s/.test(button.name) || button.name.includes('${Team2}'))))) {
      results.push({ buttonId: button.id, name, count: 0, issue: '参照先のチーム名が未設定です' });
      continue;
    }
    const row =
      query.kind === 'self'
        ? name
        : query.kind === 'row'
          ? query.row
          : undefined;
    const exclude = query.kind === 'row' && query.exclude;
    const filter = {
      ...(query.rowPosition && { rowPosition: query.rowPosition, rowOrder }),
      row,
      exclude,
      labels: query.labels,
      times: query.times,
      group: query.group,
    };
    let items = timeline;
    if (row !== undefined && !exclude) {
      if (!rows) {
        rows = new Map();
        for (const item of timeline) {
          const group = rows.get(item.actionName);
          if (group) group.push(item);
          else rows.set(item.actionName, [item]);
        }
      }
      items = rows.get(row) ?? [];
    }
    const countScenes = (criteria: Filter) => {
      const key = JSON.stringify(criteria);
      const cached = cache.get(key);
      if (cached !== undefined) return cached;
      const total =
        !criteria.rowPosition &&
        !criteria.labels &&
        !criteria.times &&
        !criteria.group &&
        !criteria.exclude
          ? items.length
          : items.reduce(
              (n, item) => n + Number(matchesCount(item, criteria)),
              0,
            );
      cache.set(key, total);
      return total;
    };
    const movieSelection = query.movieLabel && selection ? {
      buttonId:button.id, name:query.movieLabel, labels:{left:query.movieLabel},
      count:timeline.reduce((n,item)=>n+Number(item.labels?.some(l=>l.name===query.movieLabel)??false),0),
    } : undefined;
    const total = (): Pick<CountResult, 'count' | 'occurrences' | 'issue'> => {
      if (!query.tally) return { count: countScenes(filter) };
      const key = JSON.stringify([row, query.tally]);
      const cached = labelTotals.get(key);
      if (cached) return cached;
      const { count, occurrences, issue } = measureLabels(items, query.tally);
      const result = { count, occurrences, issue };
      labelTotals.set(key, result);
      return result;
    };
    const stats = total();
    const rule = query.outputRule;
    const comparison = rule && {
      name: rule.other,
      count: countScenes({ ...filter, labels: { ...filter.labels, left: rule.other } }),
    };
    results.push({
      buttonId: button.id,
      name: name.trim() ? name : button.scriptIdentifier || '集計 ' + button.id,
      ...filter,
      ...stats,
      ...(query.tally && { tally: query.tally }),
      ...(query.labelRate && { labelRateBase: items.length }),
      ...(rule &&
        comparison && {
          comparison,
          outputColor:
            stats.count > comparison.count ? rule.above : rule.otherwise,
        }),
      reportOnly: !!selection,
      ...(selection?.displayOnly && { displayOnly: true as const }),
      ...(movieSelection && {movieSelection}),
      ...(selection && archivePreview && { archivePreview: true }),
      ...(selection && movie && { authoredMovie: true }),
      ...(selection && event && { authoredEvent: true }),
    });
  }
  return results;
}

/** A passive label total is a number of labels. A movie, even if some
 * scenes carry repeated labels, still reports the number of clips. */
export function canvasTotals(results: readonly CountResult[]): ButtonCount[] {
  return results.flatMap(result => {
    if (result.issue || !(result.authoredMovie || result.archivePreview ||
        result.authoredEvent || result.displayOnly)) return [];
    const count = result.displayOnly ? result.occurrences ?? result.count : result.count;
    return [{ buttonId: result.buttonId, count }];
  });
}

// Only committed numeric outputs flow to another document. Report keeps the
// separate clip count and the reason for any ambiguity.
export function liveButtonCounts(
  results: readonly CountResult[],
): ButtonCount[] {
  return results.flatMap(
    ({
      buttonId,
      count,
      occurrences,
      labelRateBase,
      outputColor,
      issue,
      displayOnly,
      reportOnly,
    }) =>
      issue || displayOnly || reportOnly
        ? []
        : [
            {
              buttonId,
              count: occurrences ?? count,
              ...(labelRateBase !== undefined && { labelRateBase }),
              ...(outputColor && { outputColor }),
            },
          ],
  );
}
