import type { TeamContext } from '../../../../../utils/teamPlaceholder';
import type { TimelineData } from '../../../../../types/timeline/core';
import type { resolveRecordingLayout } from './nativeRecordingEdges';
import { runtimeButtonName } from './runtimeButtonName';

export type CountResult = {
  buttonId: string;
  name: string;
  row?: string;
  count: number;
};

/** Count committed instances once, independent of label multiplicity and
 * transient Code starts. No saved button, script or timeline is mutated. */
export function collectInstanceCounts(
  scripted: ReturnType<typeof resolveRecordingLayout>,
  timeline: readonly Pick<TimelineData, 'actionName'>[],
  context: TeamContext,
): CountResult[] {
  const results: CountResult[] = [];
  let rows: Map<string, number> | undefined;
  for (const button of scripted.layout?.buttons ?? []) {
    const status = scripted.statuses.get(button.id);
    if (status?.status !== 'resolved' || scripted.unavailable.has(button.id))
      continue;
    const query = status.effects.instanceCount;
    if (!query) continue;
    const name = runtimeButtonName(button, context);
    const row =
      query.kind === 'self'
        ? name
        : query.kind === 'row'
          ? query.row
          : undefined;
    if (row !== undefined && !rows) {
      rows = new Map();
      for (const { actionName } of timeline)
        rows.set(actionName, (rows.get(actionName) ?? 0) + 1);
    }
    results.push({
      buttonId: button.id,
      name,
      row,
      count: row === undefined ? timeline.length : (rows?.get(row) ?? 0),
    });
  }
  return results;
}
