import type { ActiveCodeGuard, ButtonCount, PeriodReading } from '../../../../types/ipc/codingPanelWindow';
import React from 'react';
import { Alert, Box, IconButton, Tooltip } from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import type {
  ActionDefinition,
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../types/settings/coreTypes';
import type { SCLabel } from '../../../../types/timeline/sportscode';
import type { TeamContext } from '../../../../utils/teamPlaceholder';
import { ActionLabelGroup } from './ActionLabelGroup';
import { CodePanelModeIndicator } from './CodePanelModeIndicator';
import { CustomCodeLayout } from './CustomCodeLayout';
import { DefaultCodeLayout } from './DefaultCodeLayout';

export interface EnhancedCodePanelViewProps {
  documentEditable?: boolean;
  activeMode: 'code' | 'label';
  customLayout: CodeWindowLayout | null;
  recordingProjection?: React.ComponentProps<typeof CustomCodeLayout>['recordingProjection'];
  teamContext: TeamContext;
  activeRecordings: Record<string, { startTime: number }>;
  activeCanvasButtonIds?: string[];
  primaryAction: string | null;
  instanceCounts?: ButtonCount[];
  periodLabels?: PeriodReading[];
  activeCodeGuards?: ActiveCodeGuard[];
  activeLabelButtons: Record<string, boolean>;
  isRecording: boolean;
  layoutContainerRef: React.RefObject<HTMLDivElement | null>;
  teamNames: string[];
  firstTeamName?: string;
  activeActions: ActionDefinition[];
  getActionLabels: (
    action: ActionDefinition,
  ) => { groupName: string; options: string[] }[];
  labelSelections: Record<string, Record<string, string>>;
  selectedTimelineLabels: SCLabel[];
  statusMessage: string | null;
  handleLabelSelect: (
    actionName: string,
    groupName: string,
    option: string,
  ) => void;
  handleCustomButtonClick: (
    button: CodeWindowButton,
    operation?: 'remove',
  ) => void;
  handleActionClick: (
    teamName: string,
    action: ActionDefinition,
    originalName?: string,
    color?: string,
  ) => void;
  onOpenDetachedWindow?: () => void;
}

export const EnhancedCodePanelView = ({
  documentEditable = true,
  activeMode,
  customLayout,
  recordingProjection,
  teamContext,
  activeRecordings,
  activeCanvasButtonIds,
  instanceCounts,
  periodLabels,
  activeCodeGuards,
  primaryAction,
  activeLabelButtons,
  isRecording,
  layoutContainerRef,
  teamNames,
  firstTeamName,
  activeActions,
  getActionLabels,
  labelSelections,
  selectedTimelineLabels,
  statusMessage,
  handleLabelSelect,
  handleCustomButtonClick,
  handleActionClick,
  onOpenDetachedWindow,
}: EnhancedCodePanelViewProps) => {
  const referenceTeamName = firstTeamName || teamNames[0];

  const renderLabelGroup = (
    actionName: string,
    groupName: string,
    options: string[],
    isLastGroup: boolean,
  ) => {
    const selectionForAction = labelSelections[actionName] ?? {};
    return (
      <ActionLabelGroup
        groupName={groupName}
        options={options}
        selectedOption={selectionForAction[groupName]}
        isLastGroup={isLastGroup}
        onSelect={(option) => handleLabelSelect(actionName, groupName, option)}
      />
    );
  };

  return (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        overflowY: 'auto',
        overflowX: 'auto',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          mb: 1,
          flexWrap: 'wrap',
        }}
      >
        <CodePanelModeIndicator activeMode={activeMode} />
        {onOpenDetachedWindow && (
          <Tooltip title="コードパネルを別ウィンドウで開く">
            <IconButton
              size="small"
              aria-label="コードパネルを別ウィンドウで開く"
              onClick={onOpenDetachedWindow}
            >
              <OpenInNewIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {/* A warning is delivered asynchronously from the recording owner.
          Keep the next native button under the pointer while it arrives
          or clears, including long script diagnostics in a narrow window. */}
      {customLayout?.nativeDraft ? (
        <Box sx={{ flex: '0 0 3.5rem', overflowY: 'auto', mb: 1 }}>
          {statusMessage && (
            <Alert severity="warning" sx={{ py: 0, overflowWrap: 'anywhere' }}>
              {statusMessage}
            </Alert>
          )}
        </Box>
      ) : statusMessage && (
        <Alert severity="warning" sx={{ mb: 1, py: 0 }}>
          {statusMessage}
        </Alert>
      )}

      <Box
        component="fieldset"
        disabled={!documentEditable}
        inert={!documentEditable}
        aria-disabled={!documentEditable}
        sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}
      >
        {customLayout ? (
          <CustomCodeLayout
            labelMode={activeMode === 'label'}
            layout={customLayout}
            recordingProjection={recordingProjection}
            teamContext={teamContext}
            activeButtonIds={activeCanvasButtonIds ?? []}
            instanceCounts={instanceCounts}
            periodLabels={periodLabels}
            activeCodeGuards={activeCodeGuards}
            activeLabelButtons={activeLabelButtons}
            isRecording={isRecording}
            selectedTimelineLabels={selectedTimelineLabels}
            layoutContainerRef={layoutContainerRef}
            onButtonClick={handleCustomButtonClick}
          />
        ) : (
          <DefaultCodeLayout
            teamNames={teamNames}
            referenceTeamName={referenceTeamName}
            actions={activeActions}
            primaryAction={primaryAction}
            activeRecordings={activeRecordings}
            getActionLabels={getActionLabels}
            onActionClick={handleActionClick}
            renderLabelGroup={renderLabelGroup}
          />
        )}
      </Box>
    </Box>
  );
};
