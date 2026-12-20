import type { TeamContext } from '../../../../../utils/teamPlaceholder';
import type { TimelineData } from '../../../../../types/timeline/core';
import type {
  GroupCondition,
  LabelCondition,
  TimeCondition,
} from '../../../../../shared/codeWindowScript/instanceCount';
import type { resolveRecordingLayout } from './nativeRecordingEdges';
import { runtimeButtonName } from './runtimeButtonName';

type Scene = Pick<TimelineData, 'actionName'> &
  Partial<Pick<TimelineData, 'labels' | 'startTime' | 'endTime'>>;
type Filter = {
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
};

function timeMatches(
  scene: Scene,
  { field, comparison, seconds }: TimeCondition,
): boolean {
  const value = scene[field];
  if (value === undefined || !Number.isFinite(value)) return false;
  switch (comparison) {
    case '<':
      return value < seconds;
    case '>':
      return value > seconds;
    case '<=':
      return value <= seconds;
    case '>=':
      return value >= seconds;
    case '=':
      return value === seconds;
  }
}

/** Both the count and explicit Report actions use this exact predicate.
 * Each scene is one result even if several of its labels match. */
export function matchesCount(scene: Scene, filter: Filter): boolean {
  if (
    filter.row !== undefined &&
    (scene.actionName === filter.row) === Boolean(filter.exclude)
  )
    return false;
  if (filter.times && !filter.times.every((test) => timeMatches(scene, test)))
    return false;
  const group = filter.group;
  if (group) {
    const present =
      scene.labels?.some((label) => label.group === group.name) ?? false;
    if (present === group.absent) return false;
  }
  const condition = filter.labels;
  if (!condition) return true;
  const has = (value: string): boolean =>
    !!scene.labels?.some((label) => label.name === value);
  if (!condition.operator) return has(condition.left);
  if (condition.operator === 'or')
    return has(condition.left) || has(condition.right);
  return (
    has(condition.left) &&
    has(condition.right) === (condition.operator === 'and')
  );
}

/** Retain the fast path for unfiltered counts. Index rows lazily for
 * per-row filters. Repeated identical queries share one pass per snapshot. */
export function collectInstanceCounts(
  scripted: ReturnType<typeof resolveRecordingLayout>,
  timeline: readonly Scene[],
  context: TeamContext,
  includeReport = false,
): CountResult[] {
  const results: CountResult[] = [];
  const cache = new Map<string, number>();
  let rows: Map<string, Scene[]> | undefined;
  for (const button of scripted.layout?.buttons ?? []) {
    const status = scripted.statuses.get(button.id);
    const selection = includeReport
      ? scripted.reportOnly?.get(button.id)
      : undefined;
    const query =
      selection ??
      (status?.status === 'resolved' && !scripted.unavailable.has(button.id)
        ? status.effects.instanceCount
        : undefined);
    if (!query) continue;
    const name = runtimeButtonName(button, context);
    const row =
      query.kind === 'self'
        ? name
        : query.kind === 'row'
          ? query.row
          : undefined;
    const exclude = query.kind === 'row' && query.exclude;
    const filter = {
      row,
      exclude,
      labels: query.labels,
      times: query.times,
      group: query.group,
    };
    const key = JSON.stringify(filter);
    let count = cache.get(key);
    if (count === undefined) {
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
      count =
        !query.labels && !query.times && !query.group && !exclude
          ? items.length
          : items.reduce(
              (n, item) => n + Number(matchesCount(item, filter)),
              0,
            );
      cache.set(key, count);
    }
    results.push({
      buttonId: button.id,
      name: name.trim() ? name : button.scriptIdentifier || '集計 ' + button.id,
      ...filter,
      count,
      reportOnly: !!selection,
    });
  }
  return results;
}
