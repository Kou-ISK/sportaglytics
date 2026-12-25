import { isFlagList } from '../types/timeline/reviewFlags';
import type { TimelineData, TimelineRow } from '../types/timeline/core';
import type {
  SCTimelineFile,
  SCTimelineContent,
  SCRow,
  SCLabel,
} from '../types/timeline/sportscode';
import { migrateLegacyTimelineLabels } from './timelineLabelMigration';
import { parseTimelineProvenance } from '../shared/timeline/timelineProvenance';

type LegacyTimelineData = TimelineData & {
  actionType?: unknown;
  actionResult?: unknown;
};

const getLegacyTimelineLabel = (
  item: TimelineData,
  key: 'actionType' | 'actionResult',
): string | undefined => {
  const value = (item as LegacyTimelineData)[key];
  return typeof value === 'string' && value.trim() ? value : undefined;
};

/**
 * 簡易UUID生成関数（v4形式）
 */
const generateUUID = (): string => {
  const template = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx';
  let result = '';
  for (const c of template) {
    if (c === 'x' || c === 'y') {
      const r = Math.trunc(Math.random() * 16);
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      result += v.toString(16);
    } else {
      result += c;
    }
  }
  return result;
};

/**
 * TimelineDataから必要なラベル情報を抽出または生成
 */
const extractLabelsFromTimelineData = (item: TimelineData): SCLabel[] => {
  const legacyActionType = getLegacyTimelineLabel(item, 'actionType');
  const legacyActionResult = getLegacyTimelineLabel(item, 'actionResult');
  const labels = item.labels?.map((label) => ({ ...label })) ?? [];

  if (
    legacyActionType &&
    !labels.some(
      (label) => label.group === 'Type' && label.name === legacyActionType,
    )
  ) {
    labels.push({ name: legacyActionType, group: 'Type' });
  }
  if (
    legacyActionResult &&
    !labels.some(
      (label) => label.group === 'Result' && label.name === legacyActionResult,
    )
  ) {
    labels.push({ name: legacyActionResult, group: 'Result' });
  }

  return labels;
};

/**
 * TimelineData配列をSCTimeline形式に変換
 *
 * SporTagLyticsのTimelineData配列を、アプリが扱うSCTimeline JSONに変換します。
 * 外部製品との互換性の検証範囲はdocs/sctimeline-implementation.mdを参照。
 * 各TimelineDataは個別のインスタンスとして、actionName別の行に振り分けられます。
 */
export const convertToSCTimeline = (
  timelineData: TimelineData[],
  packagePath: string = '',
  timelineRows: readonly TimelineRow[] = [],
): SCTimelineFile => {
  // Seed rows in document order, including rows that currently have no instances.
  const rows: SCRow[] = [];
  const byName = new Map<string, SCRow>();
  const appendRow = (name: string, uniqueId: string, color: string): SCRow => {
    const row: SCRow = {
      rowNum: rows.length + 1,
      modifyCount: 1,
      name,
      uniqueId,
      color,
      instances: [],
    };
    rows.push(row);
    byName.set(name, row);
    return row;
  };
  for (const row of timelineRows) appendRow(row.name, row.id, row.color);
  for (const item of timelineData) {
    const name = item.actionName || 'Unknown';
    const row =
      byName.get(name) ??
      appendRow(name, generateUUID(), generateColorForAction(name));
    row.instances.push({
      uniqueId: item.id,
      instanceNum: row.instances.length + 1,
      modifyCount: 1,
      startTime: item.startTime,
      endTime: item.endTime,
      notes: item.memo || '',
      sharing: true,
      labels: extractLabelsFromTimelineData(item).map(({ name, group }) => ({
        name,
        group: group ?? '',
      })),
    });
  }

  // SCTimeline形式のファイル構造を生成
  const timeline: SCTimelineContent = {
    packagePath,
    uniqueId: generateUUID(),
    currentModifyCount: 1,
    labels: [],
    rows,
  };

  return {
    timeline,
  };
};

/**
 * SCTimeline形式からTimelineData配列に変換
 *
 * アプリが扱うSCTimeline JSONを、SporTagLyticsのTimelineData配列に変換します。
 * labels配列中心の TimelineData に変換します。
 */
export const convertFromSCTimeline = (
  scTimeline: SCTimelineFile,
): TimelineData[] => {
  const timelineData: TimelineData[] = [];

  for (const row of scTimeline.timeline.rows) {
    for (const instance of row.instances) {
      const labels = instance.labels?.map((label) => ({ ...label })) ?? [];

      // TimelineDataに変換
      const item: TimelineData = {
        id: instance.uniqueId,
        actionName: row.name,
        startTime: instance.startTime,
        endTime: instance.endTime,
        memo: instance.notes,
        // labels配列をそのまま保持（SCTimeline形式互換）
        labels,
      };

      timelineData.push(item);
    }
  }

  // startTime順にソート
  timelineData.sort((a, b) => a.startTime - b.startTime);

  return timelineData;
};

/**
 * TimelineDataの正規化
 *
 * labels配列が存在しない古い形式のTimelineDataに対して、
 * actionType/actionResultからType/Resultラベルを生成します。
 */
export const normalizeTimelineData = (
  data: unknown,
  labelMode: 'legacy' | 'preserve' = 'legacy',
): TimelineData => {
  const raw = data as TimelineData & {
    actionType?: unknown;
    actionResult?: unknown;
    labels?: unknown;
    id?: unknown;
    actionName?: unknown;
    startTime?: unknown;
    endTime?: unknown;
    memo?: unknown;
    color?: unknown;
  };

  const rawLabels: SCLabel[] = Array.isArray(raw.labels)
    ? raw.labels.reduce<SCLabel[]>((acc, label) => {
        if (!label || typeof label !== 'object') return acc;
        const name = (label as { name?: unknown }).name;
        const group = (label as { group?: unknown }).group;
        if (typeof name !== 'string') return acc;
        if (typeof group === 'string') {
          acc.push({ name, group });
        } else {
          acc.push({ name });
        }
        return acc;
      }, [])
    : [];
  const normalizedLabels =
    labelMode === 'legacy' ? migrateLegacyTimelineLabels(rawLabels) : rawLabels;

  const legacyActionType =
    labelMode === 'legacy' &&
    typeof raw.actionType === 'string' &&
    raw.actionType.trim()
      ? raw.actionType
      : undefined;
  const legacyActionResult =
    labelMode === 'legacy' &&
    typeof raw.actionResult === 'string' &&
    raw.actionResult.trim()
      ? raw.actionResult
      : undefined;

  if (
    !normalizedLabels.some(
      (label) => label.group === 'Type' && label.name === legacyActionType,
    ) &&
    legacyActionType
  ) {
    normalizedLabels.push({ name: legacyActionType, group: 'Type' });
  }
  if (
    !normalizedLabels.some(
      (label) => label.group === 'Result' && label.name === legacyActionResult,
    ) &&
    legacyActionResult
  ) {
    normalizedLabels.push({ name: legacyActionResult, group: 'Result' });
  }

  const provenance = parseTimelineProvenance(raw.provenance);
  return {
    id: typeof raw.id === 'string' ? raw.id : generateUUID(),
    actionName: typeof raw.actionName === 'string' ? raw.actionName : '',
    startTime:
      typeof raw.startTime === 'number' && Number.isFinite(raw.startTime)
        ? raw.startTime
        : 0,
    endTime:
      typeof raw.endTime === 'number' && Number.isFinite(raw.endTime)
        ? raw.endTime
        : 0,
    ...(isFlagList(raw.reviewFlags) && { reviewFlags: [...raw.reviewFlags] }),
    memo: typeof raw.memo === 'string' ? raw.memo : '',
    // A versioned document can omit labels. Editing another instance after
    // reopening must not materialize an empty array on untouched instances.
    ...(labelMode === 'preserve' && raw.labels === undefined
      ? {}
      : { labels: normalizedLabels }),
    ...(typeof raw.color === 'string' ? { color: raw.color } : {}),
    ...(provenance ? { provenance } : {}),
  };
};

/**
 * アクション名に基づいて色を生成
 * SCTimelineでは各行に色が設定されているため、一貫性のある色を生成
 */
const generateColorForAction = (actionName: string): string => {
  // 未指定の行へ割り当てるデフォルトのカラーパレット
  const colors = [
    '#E9E9E9', // グレー
    '#3890E0', // 青
    '#E03838', // 赤
    '#38E090', // 緑
    '#E0A838', // オレンジ
    '#9038E0', // 紫
    '#E03890', // ピンク
    '#38E0E0', // シアン
  ];

  // actionNameのハッシュ値を計算して色を選択
  let hash = 0;
  for (let i = 0; i < actionName.length; i++) {
    const code = actionName.codePointAt(i) ?? 0;
    hash = (hash << 5) - hash + code;
    hash = hash & hash; // 32bit整数に変換
  }

  const colorIndex = Math.abs(hash) % colors.length;
  return colors[colorIndex];
};
