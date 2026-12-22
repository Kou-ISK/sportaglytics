import { parsePeriodLabel } from '../../../../../shared/codeWindowScript/periodLabel';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import type { PeriodReading } from '../../../../../types/ipc/codingPanelWindow';
import type { Scene } from './measureLabels';

/** A single committed timeline snapshot. A capture clock, scrub, outstanding
 * interval or previous document is never a substitute for a marker. */
export function periodReadings(
  layout: CodeWindowLayout | null | undefined, timeline: readonly Scene[] | undefined,
): PeriodReading[] | undefined {
  if (!layout?.nativeDraft || !timeline?.length) return;
  const plans = layout.buttons.flatMap(button => {
    if (button.type !== 'native' || button.nativeOrigin?.role !== 'label' || !button.scriptSource) return [];
    const plan = parsePeriodLabel(button.scriptSource);
    return plan ? [{ buttonId: button.id, plan }] : [];
  });
  if (!plans.length) return;
  const rows = new Map<string, number[]>();
  const invalid = new Set<string>();
  for (const { actionName, startTime } of timeline) {
    if (startTime === undefined || !Number.isFinite(startTime) || startTime < 0) {
      invalid.add(actionName);
      continue;
    }
    const times = rows.get(actionName) ?? [];
    times.push(startTime);
    rows.set(actionName, times);
  }
  for (const times of rows.values()) times.sort((a, b) => a - b);
  return plans.flatMap(({ buttonId, plan }) => {
    const marks = rows.get(plan.marker);
    if (!marks?.length || invalid.has(plan.marker) || invalid.has(plan.tick)) return [];
    const last = marks[marks.length - 1];
    const ticks = rows.get(plan.tick) ?? [];
    if (!plan.later && marks[0] === 0) return [];
    const later = !!plan.later && last > marks[0];
    // Upper bound excludes all ticks exactly on the second marker.
    let lo = 0, hi = ticks.length;
    while (later && lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (ticks[mid] <= last) lo = mid + 1;
      else hi = mid;
    }
    return [{ buttonId, later, count: ticks.length - lo }];
  });
}
