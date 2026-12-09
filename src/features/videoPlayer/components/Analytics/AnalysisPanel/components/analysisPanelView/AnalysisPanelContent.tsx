import { LabelRateReport } from '../LabelRateReport';
import React from 'react';
import { CircularProgress, Stack, Typography } from '@mui/material';
import type { TimelineData } from '../../../../../../../types/timeline/core';
import type { AnalysisView } from '../../../../../../../types/analysis/view';
import type { CreateMomentumDataFn } from '../../../../../../../types/analysis/momentum';
import type { MatrixAxisConfig } from '../../../../../../../types/analysis/matrix';
import type { DashboardSeriesFilter } from '../../../../../../../types/settings/coreTypes';
import type { MatrixFilterState } from '../../controllers/matrixFilterUtils';
import type { PlaylistItem } from '../../../../../../../types/playlist/core';
import { AIAnalysisTab } from '../AIAnalysisTab';
import { DashboardTab } from '../DashboardTab';
import { MatrixTab } from '../MatrixTab';
import { MomentumTab } from '../MomentumTab';

interface AnalysisPanelContentProps {
  disableAnimation?: boolean;
  currentView: AnalysisView;
  isSyncing: boolean;
  hasTimelineData: boolean;
  timeline: TimelineData[];
  resolvedTeamNames: string[];
  onReviewInstances?: (items: TimelineData[]) => void;
  onJumpToSegment?: (segment: TimelineData) => void;
  onCreateAiPlaylist?: (payload: {
    name: string;
    items: PlaylistItem[];
  }) => Promise<void> | void;
  dashboardFilters: DashboardSeriesFilter;
  onDashboardFiltersChange: (filters: DashboardSeriesFilter) => void;
  matrixAxes: {
    row: MatrixAxisConfig;
    column: MatrixAxisConfig;
  };
  onMatrixAxesChange: (axes: {
    row: MatrixAxisConfig;
    column: MatrixAxisConfig;
  }) => void;
  matrixFilters: MatrixFilterState;
  onMatrixFiltersChange: (filters: MatrixFilterState) => void;
  createMomentumData: CreateMomentumDataFn;
}

export const AnalysisPanelContent = ({
  disableAnimation = false,
  currentView,
  isSyncing,
  hasTimelineData,
  timeline,
  resolvedTeamNames,
  onReviewInstances,
  onJumpToSegment,
  onCreateAiPlaylist,
  dashboardFilters,
  onDashboardFiltersChange,
  matrixAxes,
  onMatrixAxesChange,
  matrixFilters,
  onMatrixFiltersChange,
  createMomentumData,
}: AnalysisPanelContentProps): React.JSX.Element => {
  return (
    <>
      {isSyncing && !hasTimelineData && (
        <Stack
          spacing={1}
          sx={{
            p: 4,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <CircularProgress size={24} />
          <Typography variant="body2" color="text.secondary">
            タイムラインを同期中です...
          </Typography>
        </Stack>
      )}

      {!isSyncing && currentView === 'dashboard' && (
        <DashboardTab
          disableAnimation={disableAnimation}
          hasData={hasTimelineData}
          timeline={timeline}
          teamNames={resolvedTeamNames}
          emptyMessage="ダッシュボードを表示するにはタイムラインを作成してください。"
          onJumpToSegment={onJumpToSegment}
          dashboardFilters={dashboardFilters}
          onDashboardFiltersChange={onDashboardFiltersChange}
        />
      )}

      {!isSyncing && currentView === 'matrix' && (
        <MatrixTab
          teamNames={resolvedTeamNames}
          hasData={hasTimelineData}
          timeline={timeline}
          onJumpToSegment={onJumpToSegment}
          emptyMessage="クロス集計を表示するにはタイムラインを作成してください。"
          onReviewInstances={onReviewInstances}
          totalTimelineCount={timeline.length}
          matrixAxes={matrixAxes}
          onMatrixAxesChange={onMatrixAxesChange}
          matrixFilters={matrixFilters}
          onMatrixFiltersChange={onMatrixFiltersChange}
          onCreateAiPlaylist={onCreateAiPlaylist}
        />
      )}

      {!isSyncing && currentView === 'momentum' && (
        <MomentumTab
          disableAnimation={disableAnimation}
          hasData={hasTimelineData}
          createMomentumData={createMomentumData}
          teamNames={resolvedTeamNames}
          timeline={timeline}
          emptyMessage="モメンタムを表示するにはタイムラインを作成してください。"
          onJumpToSegment={onJumpToSegment}
        />
      )}

      {!isSyncing && currentView === 'report' && (
        <LabelRateReport
          timeline={timeline}
          onReview={onReviewInstances}
          onCreatePlaylist={onCreateAiPlaylist}
        />
      )}

      {!isSyncing && currentView === 'ai' && (
        <AIAnalysisTab
          hasData={hasTimelineData}
          timeline={timeline}
          emptyMessage="AI分析を表示するにはタイムラインを作成してください。"
          onCreateAiPlaylist={onCreateAiPlaylist}
          onJumpToSegment={onJumpToSegment}
          totalTimelineCount={timeline.length}
        />
      )}
    </>
  );
};
