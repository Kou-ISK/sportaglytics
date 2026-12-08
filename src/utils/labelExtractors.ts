import type { TimelineData } from '../types/timeline/core';
import type { SCLabel } from '../types/timeline/sportscode';

const normalizeActionName = (value: string): string => {
  if (!value) return '';
  return value
    .replace(/\u3000/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export const normalizeLabelGroupName = (
  group: string | undefined,
): string | undefined => {
  const normalized = normalizeActionName(group ?? '');
  return normalized || group;
};

const isSameLabelGroup = (
  actual: string | undefined,
  expected: string,
): boolean => {
  return normalizeLabelGroupName(actual) === normalizeLabelGroupName(expected);
};

type LegacyTimelineData = TimelineData & {
  actionType?: unknown;
  actionResult?: unknown;
};

const getLegacyLabelValue = (
  item: TimelineData,
  key: 'actionType' | 'actionResult',
): string | undefined => {
  const value = (item as LegacyTimelineData)[key];
  return typeof value === 'string' && value.trim() ? value : undefined;
};

/**
 * TimelineDataからlabels配列を取得し、group別に分類
 * labels配列が存在しない場合は、旧actionType/actionResultからType/Resultを生成
 */
export const getLabelsFromTimelineData = (item: TimelineData): SCLabel[] => {
  // Current documents own their group identity; only input loaders migrate legacy groups.
  if (item.labels) return item.labels.map((label) => ({ ...label }));
  const labels: SCLabel[] = [];
  const legacyActionType = getLegacyLabelValue(item, 'actionType');
  const legacyActionResult = getLegacyLabelValue(item, 'actionResult');

  if (legacyActionType) labels.push({ name: legacyActionType, group: 'Type' });
  if (legacyActionResult)
    labels.push({ name: legacyActionResult, group: 'Result' });
  return labels;
};

/**
 * TimelineDataから特定のgroupに属するラベル名を取得
 * 見つからない場合は undefined を返す
 */
export const getLabelByGroup = (
  item: TimelineData,
  group: string,
): string | undefined => {
  const labels = getLabelsFromTimelineData(item);
  const label = labels.find((l) => isSameLabelGroup(l.group, group));
  return label?.name;
};

/**
 * TimelineDataから特定のgroupに属するラベル名を取得（フォールバック付き）
 * 見つからない場合は fallback を返す
 */
export const getLabelByGroupWithFallback = (
  item: TimelineData,
  group: string,
  fallback: string = '未設定',
): string => {
  return getLabelByGroup(item, group) ?? fallback;
};

/**
 * TimelineData配列から特定のgroupに属する全てのユニークなラベル名を抽出
 * ソート済みで返す
 */
export const extractUniqueLabelsForGroup = (
  timeline: TimelineData[],
  group: string,
): string[] => {
  const labelSet = new Set<string>();

  for (const item of timeline) {
    const label = getLabelByGroup(item, group);
    if (label) {
      labelSet.add(label);
    }
  }

  return Array.from(labelSet).sort((a, b) => a.localeCompare(b));
};

/**
 * TimelineData配列から全てのユニークなgroup名を抽出
 * ソート済みで返す
 */
export const extractUniqueGroups = (timeline: TimelineData[]): string[] => {
  const groupSet = new Set<string>();

  for (const item of timeline) {
    const labels = getLabelsFromTimelineData(item);
    for (const label of labels) {
      if (label.group) {
        groupSet.add(label.group);
      }
    }
  }

  return Array.from(groupSet).sort((a, b) => a.localeCompare(b));
};

/** Split a row only when its prefix matches an explicitly known team. */
export const classifyActionName = (
  actionName: string,
  knownTeams: readonly string[],
): { team: string | null; action: string } => {
  const row = normalizeActionName(actionName);
  let match: { name: string; prefix: string } | undefined;
  for (const name of knownTeams) {
    const prefix = normalizeActionName(name);
    if (
      prefix &&
      row.startsWith(`${prefix} `) &&
      (!match || prefix.length > match.prefix.length)
    ) {
      match = { name, prefix };
    }
  }
  return match
    ? { team: match.name, action: row.slice(match.prefix.length + 1) }
    : { team: null, action: actionName };
};

/**
 * TimelineData配列から team (actionNameの最初の単語) を抽出
 */
export const extractTeamFromActionName = (actionName: string): string => {
  const normalized = normalizeActionName(actionName);
  if (!normalized) return '未設定';
  const parts = normalized.split(' ');
  return parts[0] || '未設定';
};

/**
 * TimelineData配列から action (actionNameのteam部分を除いた残り) を抽出
 */
export const extractActionFromActionName = (actionName: string): string => {
  const normalized = normalizeActionName(actionName);
  if (!normalized) return '未設定';
  const parts = normalized.split(' ');
  return parts.slice(1).join(' ') || parts[0] || '未設定';
};

/**
 * TimelineData配列から全てのユニークなteam名を抽出
 * ソート済みで返す
 */
export const extractUniqueTeams = (timeline: TimelineData[]): string[] => {
  const teamSet = new Set<string>();

  for (const item of timeline) {
    const team = extractTeamFromActionName(item.actionName);
    teamSet.add(team);
  }

  return Array.from(teamSet).sort((a, b) => a.localeCompare(b));
};

/**
 * TimelineData配列から特定のteamに属する全てのユニークなaction名を抽出
 * ソート済みで返す
 */
export const extractUniqueActionsForTeam = (
  timeline: TimelineData[],
  team: string,
): string[] => {
  const actionSet = new Set<string>();

  for (const item of timeline) {
    const itemTeam = extractTeamFromActionName(item.actionName);
    if (itemTeam === team) {
      const action = extractActionFromActionName(item.actionName);
      actionSet.add(action);
    }
  }

  return Array.from(actionSet).sort((a, b) => a.localeCompare(b));
};

/** Detached legacy consumers may omit metadata; saved packages always pass it, even when empty. */
export const resolveAnalysisCode = (
  actionName: string,
  teamNames?: readonly string[],
): { team: string | null; action: string } =>
  teamNames === undefined
    ? {
        team: extractTeamFromActionName(actionName),
        action: extractActionFromActionName(actionName),
      }
    : classifyActionName(actionName, teamNames);
