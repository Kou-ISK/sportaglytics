import type { TimelineData } from '../types/timeline/core';
import { classifyActionName } from './labelExtractors';

export const getTimelineTeamOrder = (
  timeline: TimelineData[],
  knownTeams: readonly string[],
): string[] => {
  const actionNames = Array.from(
    new Set(timeline.map((item) => item.actionName)),
  ).sort((a, b) => a.localeCompare(b));

  const teams: string[] = [];
  for (const actionName of actionNames) {
    const { team } = classifyActionName(actionName, knownTeams);
    if (team && !teams.includes(team)) {
      teams.push(team);
    }
  }
  return [...new Set([...teams, ...knownTeams.filter((name) => name.trim())])];
};
