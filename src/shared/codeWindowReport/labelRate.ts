import type { TimelineData } from '../../types/timeline/core';
import type { SCLabel } from '../../types/timeline/sportscode';
import { getLabelsFromTimelineData } from '../../utils/labelExtractors';

export interface LabelRateDefinition {
  row: string;
  /** The user explicitly bound this row and these grouped label values. */
  mappingConfirmed?: true;
  population: 'row' | 'outcomes';
  eligible: SCLabel[];
  success: SCLabel[];
}

export interface LabelRateResult {
  state: 'unconfigured' | 'unmapped' | 'empty' | 'ready';
  denominator: TimelineData[];
  numerator: TimelineData[];
}

export const labelKey = (label: SCLabel): string =>
  JSON.stringify([label.group ?? '', label.name]);

export function collectReportLabels(
  entries: TimelineData[],
): Map<string, SCLabel> {
  const options = new Map<string, SCLabel>();
  for (const item of entries) {
    for (const label of getLabelsFromTimelineData(item))
      options.set(labelKey(label), label);
  }
  return options;
}

export function evaluateLabelRate(
  timeline: TimelineData[],
  definition: LabelRateDefinition,
  declaredRows: readonly string[] = [],
): LabelRateResult {
  const empty = (state: LabelRateResult['state']): LabelRateResult => ({
    state,
    numerator: [],
    denominator: [],
  });
  const { row, population, success, eligible } = definition;
  if (
    !row ||
    !success.length ||
    (population === 'outcomes' && !eligible.length)
  )
    return empty('unconfigured');
  const rowItems = timeline.filter((item) => item.actionName === row);
  if (!rowItems.length && !declaredRows.includes(row)) return empty('unmapped');
  const outcomes = population === 'outcomes';
  const eligibleKeys = new Set(eligible.map(labelKey));
  const successKeys = success.map(labelKey);
  if (outcomes && !successKeys.every((key) => eligibleKeys.has(key)))
    return empty('unconfigured');
  const vocabulary = collectReportLabels(rowItems);
  if (
    rowItems.length &&
    !definition.mappingConfirmed &&
    (!successKeys.every((key) => vocabulary.has(key)) ||
      (outcomes && !eligible.every((label) => vocabulary.has(labelKey(label)))))
  )
    return empty('unmapped');
  const denominator: TimelineData[] = [],
    numerator: TimelineData[] = [];
  const seen = new Set<string>();
  for (const item of rowItems) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const labels = new Set(getLabelsFromTimelineData(item).map(labelKey));
    if (outcomes && ![...labels].some((key) => eligibleKeys.has(key))) continue;
    denominator.push(item);
    if (
      outcomes
        ? successKeys.some((key) => labels.has(key))
        : successKeys.every((key) => labels.has(key))
    )
      numerator.push(item);
  }
  return {
    state: denominator.length ? 'ready' : 'empty',
    numerator,
    denominator,
  };
}
