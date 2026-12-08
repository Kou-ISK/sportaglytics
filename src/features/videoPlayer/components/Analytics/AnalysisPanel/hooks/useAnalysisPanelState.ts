import { useMemo } from 'react';
import type { TimelineData } from '../../../../../../types/timeline/core';
import type { CreateMomentumDataFn } from '../../../../../../types/analysis/momentum';
import type { RechartsDatum } from '../../../../../../types/analysis/chart';
import { useAnalysis } from '../../../../analysis/hooks/useAnalysis';

interface UseAnalysisPanelStateParams {
  timeline: TimelineData[];
  teamNames: string[];
}

export interface AnalysisPanelDerivedState {
  possessionData: RechartsDatum[];
  hasTimelineData: boolean;
  resolvedTeamNames: string[];
  countActionResultByTeamName: (
    teamName: string,
    actionName: string,
  ) => RechartsDatum[];
  countActionTypeByTeamName: (
    teamName: string,
    actionName: string,
  ) => RechartsDatum[];
  createMomentumData: CreateMomentumDataFn;
}

export const useAnalysisPanelState = ({
  timeline,
  teamNames,
}: UseAnalysisPanelStateParams): AnalysisPanelDerivedState => {
  const {
    calculateActionDuration,
    countActionResultByTeamName,
    countActionTypeByTeamName,
    createMomentumData,
  } = useAnalysis(timeline);

  const possessionData = useMemo(
    () =>
      calculateActionDuration().filter((item) =>
        item.name.includes('ポゼッション'),
      ),
    [calculateActionDuration],
  );

  const hasTimelineData = timeline.length > 0;

  const resolvedTeamNames = useMemo(
    () => [...new Set(teamNames.filter((name) => name.trim()))],
    [teamNames],
  );

  return {
    possessionData,
    hasTimelineData,
    resolvedTeamNames,
    countActionResultByTeamName,
    countActionTypeByTeamName,
    createMomentumData,
  };
};
