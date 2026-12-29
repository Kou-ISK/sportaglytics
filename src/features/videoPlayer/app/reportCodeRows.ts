import type { CodeWindowButton } from '../../../types/settings/coreTypes';
import type { LabelRateDefinition } from '../../../types/settings/codeWindowReport';
import type { ChartSource } from '../components/Controls/domain/aggregateChart';
import type { reportProjection } from '../components/Controls/domain/reportProjection';
import { runtimeButtonName } from '../components/Controls/domain/runtimeButtonName';
import { containsUnresolvedTeamPlaceholder } from '../../../utils/teamPlaceholder';

export type ReportCodes = ReadonlyMap<string, CodeWindowButton>;

// Read only the projected title that recording would use. Never consume SHOW
// output, infer a role from a name, or evaluate a user script here.
export function reportCodes(
  view: ReturnType<typeof reportProjection>,
): ReportCodes {
  const result = new Map<string, CodeWindowButton>();
  const seen = new Set<string>();
  for (const button of view.layout?.buttons ?? []) {
    const { id } = button;
    if (seen.has(id)) {
      result.delete(id);
      continue;
    }
    seen.add(id);
    const status = view.statuses.get(id);
    if (
      button.type !== 'action' ||
      !id.trim() ||
      id.length > 1024 ||
      !button.name.trim() ||
      (button.nativeOrigin && button.nativeOrigin.role !== 'code') ||
      view.unavailable.has(id) ||
      view.waiting.has(id) ||
      status?.status === 'blocked' ||
      (status?.status === 'resolved' &&
        (status.effects.stateDependent || status.effects.inactiveState))
    )
      continue;
    result.set(id, button);
  }
  return result;
}

export function codeRow(
  codes: ReportCodes | undefined,
  id: string,
  teams: readonly string[],
) {
  const button = codes?.get(id);
  if (!button) return;
  if (button.nativeOrigin) return button.name;
  const [team1Name = '', team2Name = ''] = teams;
  if (
    (!team1Name.trim() && /^Team1\s/.test(button.name)) ||
    (!team2Name.trim() && /^Team2\s/.test(button.name))
  )
    return;
  const name = runtimeButtonName(button, { team1Name, team2Name });
  if (!name.trim() || containsUnresolvedTeamPlaceholder(name)) return;
  return name;
}

export function rateRow(
  d: LabelRateDefinition,
  codes: ReportCodes | undefined,
  teams: readonly string[],
) {
  if (!d.rowButtonId) return d;
  const row = codeRow(codes, d.rowButtonId, teams);
  return row ? { ...d, row } : undefined;
}

// Align a shared team only after an explicit choice. Keep original package
// identities and positions for playback and Main's Playlist authorization.
export function commonTeams(options: readonly ChartSource[]) {
  if (
    new Set(options.map((s) => s.pkg)).size < 2 ||
    options.some(
      ({ pkg: { teams } }) =>
        teams.length !== 2 ||
        teams.some((t) => !t.trim() || t.trim() !== t) ||
        teams[0] === teams[1],
    )
  )
    return [];
  return options[0].pkg.teams.filter((name) =>
    options.every(({ pkg }) => pkg.teams.includes(name)),
  );
}

export function alignTeams(options: ChartSource[], first: string) {
  if (!first || !commonTeams(options).includes(first)) return options;
  return options.map((source) => {
    const { pkg } = source;
    if (pkg.teams[0] === first) return { ...source };
    return { ...source, pkg: { ...pkg, teams: [first, pkg.teams[0]] } };
  });
}
