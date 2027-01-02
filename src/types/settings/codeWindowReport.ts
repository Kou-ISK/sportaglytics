import type { SCLabel } from '../timeline/sportscode';

export interface LabelRateDefinition {
  row: string;
  /** STCW v14: bind to a stable Code id, never cache its current title. */
  rowButtonId?: string;
  /** Bound explicitly, including outcomes with no occurrences in a later match. */
  mappingConfirmed?: true;
  population: 'row' | 'outcomes';
  eligible: SCLabel[];
  success: SCLabel[];
}

export interface ReportCard {
  id: string;
  title: string;
  width: 1 | 2;
  definition: LabelRateDefinition;
}

export interface CodeWindowReport {
  cards: ReportCard[];
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 1024;
const onlyKeys = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).every((key) => keys.includes(key));
const labels = (value: unknown): value is SCLabel[] =>
  Array.isArray(value) &&
  value.length <= 256 &&
  value.every(
    (item) =>
      record(item) &&
      onlyKeys(item, ['group', 'name']) &&
      text(item.name) &&
      item.name.trim() !== '' &&
      (item.group === undefined || text(item.group)),
  );

export function isCodeWindowReport(value: unknown): value is CodeWindowReport {
  if (
    !record(value) ||
    !onlyKeys(value, ['cards']) ||
    !Array.isArray(value.cards) ||
    value.cards.length > 64
  )
    return false;
  const ids = new Set<string>();
  return value.cards.every((card) => {
    if (
      !record(card) ||
      !onlyKeys(card, ['id', 'width', 'title', 'definition']) ||
      !text(card.id) ||
      !card.id ||
      ids.has(card.id) ||
      !text(card.title) ||
      (card.width !== 1 && card.width !== 2)
    )
      return false;
    ids.add(card.id);
    const d = card.definition;
    return (
      record(d) &&
      onlyKeys(d, [
        'row',
        'rowButtonId',
        'population',
        'eligible',
        'success',
        'mappingConfirmed',
      ]) &&
      (d.mappingConfirmed === undefined || d.mappingConfirmed === true) &&
      text(d.row) &&
      (d.rowButtonId === undefined ||
        (d.row === '' && text(d.rowButtonId) && d.rowButtonId.trim() !== '')) &&
      (d.population === 'row' || d.population === 'outcomes') &&
      labels(d.eligible) &&
      labels(d.success)
    );
  });
}

export function usesReportCodeRows(report: unknown) {
  return (
    isCodeWindowReport(report) &&
    report.cards.some((c) => c.definition.rowButtonId !== undefined)
  );
}
