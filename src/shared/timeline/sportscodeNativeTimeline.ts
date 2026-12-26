import type { TimelineDocument } from '../../types/timeline/core';
import type { SCLabel } from '../../types/timeline/sportscode';
import { MAX_PACKAGE_JSON_BYTES, isWithinPackageJsonSizeLimit } from '../packageJsonLimits';
import { validateTimelineDocumentData } from './timelineValidation';

const MAX_ROWS = 50_000;
const MAX_INSTANCES = 50_000;
const MAX_SECONDS = 24 * 60 * 60;

const asRecord = (v: unknown): Record<string, unknown> | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
const name = (v: unknown): v is string =>
  typeof v === 'string' && v.trim().length > 0 && !v.includes('\0');
const index = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const seconds = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_SECONDS;
const bad = (field: string): never => {
  throw new Error(
    `Sportscodeのタイムラインを読み込めません（${field}）。原本は変更していません。`,
  );
};

const readLabels = (v: unknown): SCLabel[] => {
  if (!Array.isArray(v)) return bad('ラベル一覧');
  return v.map((l: unknown) => {
    const label = asRecord(l);
    if (
      !label ||
      typeof label.name !== 'string' ||
      typeof label.group !== 'string'
    ) {
      return bad('ラベル名・グループ');
    }
    return { name: label.name, group: label.group };
  });
};

/**
 * Normalize the observed JSON SCTimeline subset; never open packagePath.
 * The caller must verify matching video and duration before committing.
 */
export const convertSportscodeNativeTimeline = (
  text: string,
): TimelineDocument => {
  if (!isWithinPackageJsonSizeLimit(text)) return bad('ファイルサイズ');
  let decoded: unknown;
  try {
    decoded = JSON.parse(text);
  } catch {
    return bad('JSON形式');
  }
  const timeline = asRecord(asRecord(decoded)?.timeline);
  if (
    !timeline ||
    !name(timeline.uniqueId) ||
    !Array.isArray(timeline.rows) ||
    timeline.rows.length > MAX_ROWS
  ) {
    return bad('形式・行一覧');
  }

  const document: TimelineDocument = { version: 2, rows: [], instances: [] };
  const rowNumbers = new Set<number>();
  const sortedRows = timeline.rows
    .map((value: unknown) => {
      const row = asRecord(value);
      if (
        !row ||
        !index(row.rowNum) ||
        !name(row.name) ||
        !name(row.uniqueId) ||
        typeof row.color !== 'string' ||
        !/^#[a-f0-9]{6}$/i.test(row.color) ||
        !Array.isArray(row.instances) ||
        rowNumbers.has(row.rowNum)
      ) {
        return bad('行番号・行名・色・場面一覧');
      }
      rowNumbers.add(row.rowNum);
      return {
        number: row.rowNum,
        id: row.uniqueId,
        name: row.name,
        color: row.color,
        instances: row.instances as unknown[],
      };
    })
    .sort((a, b) => a.number - b.number);

  // Normalize once per row before repeating its name in every instance.
  // Bound expansion before building a potentially oversized JSON string.
  const encoder = new TextEncoder();
  let nameBudget = MAX_PACKAGE_JSON_BYTES;
  for (const row of sortedRows) {
    nameBudget -=
      encoder.encode(JSON.stringify(row.name)).length * (1 + row.instances.length);
    if (nameBudget < 0) return bad('変換結果のサイズ');
    document.rows.push({ id: row.id, name: row.name, color: row.color });
    if (row.instances.length + document.instances.length > MAX_INSTANCES) {
      return bad('場面数');
    }
    for (const value of row.instances) {
      const item = asRecord(value);
      if (
        !item ||
        !name(item.uniqueId) ||
        !seconds(item.startTime) ||
        !seconds(item.endTime) ||
        item.endTime < item.startTime ||
        typeof item.notes !== 'string'
      ) {
        return bad('場面のID・時刻・メモ');
      }
      document.instances.push({
        id: item.uniqueId,
        actionName: row.name,
        startTime: item.startTime,
        endTime: item.endTime,
        memo: item.notes,
        labels: readLabels(item.labels),
      });
    }
  }
  document.instances.sort((a, b) => a.startTime - b.startTime);
  validateTimelineDocumentData(document);
  if (!isWithinPackageJsonSizeLimit(JSON.stringify(document)))
    return bad('変換結果のサイズ');
  return document;
};
