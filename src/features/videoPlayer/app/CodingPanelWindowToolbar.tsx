import React from 'react';
import {
  Box,
  IconButton,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import AssessmentIcon from '@mui/icons-material/Assessment';
import EditIcon from '@mui/icons-material/Edit';
import LabelIcon from '@mui/icons-material/Label';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import SaveIcon from '@mui/icons-material/Save';
import SaveAsIcon from '@mui/icons-material/SaveAs';

export type CodingPanelWindowMode = 'code' | 'label' | 'edit' | 'report';
export const CODING_PANEL_WINDOW_CREATION_ACTIONS_ID =
  'coding-panel-window-creation-actions';

interface CodingPanelWindowToolbarProps {
  mode: CodingPanelWindowMode;
  recordingView?: boolean;
  modeLocked?: boolean;
  readOnly?: boolean;
  title: string;
  canSave: boolean;
  recordingActions?: React.ReactNode;
  onOpenReport?: () => void;
  onModeChange: (
    event: React.MouseEvent<HTMLElement>,
    mode: CodingPanelWindowMode | null,
  ) => void;
  onSave: React.MouseEventHandler<HTMLButtonElement>;
  onSaveAs: React.MouseEventHandler<HTMLButtonElement>;
}

const compactIconButtonSx = {
  width: 30,
  height: 30,
  p: 0.5,
} as const;

export const CodingPanelWindowToolbar = ({
  mode,
  recordingView,
  modeLocked,
  readOnly,
  title,
  canSave,
  recordingActions,
  onModeChange,
  onOpenReport,
  onSave,
  onSaveAs,
}: CodingPanelWindowToolbarProps): React.ReactElement => {
  return (
    <Stack
      direction="row"
      spacing={0.5}
      alignItems="center"
      sx={{
        minHeight: 38,
        flexShrink: 0,
        overflowX: 'auto',
        bgcolor: (theme) => theme.custom.tokens.surface.work,
        px: 1,
        py: 0.25,
        borderBottom: '1px solid',
        borderColor: 'divider',
      }}
    >
      <ToggleButtonGroup
        aria-label="コードウィンドウのモード"
        exclusive
        size="small"
        value={mode}
        onChange={onModeChange}
        sx={{
          flexShrink: 0,
          '& .MuiToggleButton-root': {
            minWidth: 30,
            width: 30,
            height: 30,
            p: 0.5,
          },
        }}
      >
        <Tooltip title="コードモード">
          <ToggleButton value="code" aria-label="コード">
            <PlayArrowIcon fontSize="small" />
          </ToggleButton>
        </Tooltip>
        {!recordingView && (
          <Tooltip title="ラベルモード">
            <ToggleButton value="label" aria-label="ラベル">
              <LabelIcon fontSize="small" />
            </ToggleButton>
          </Tooltip>
        )}
        <Tooltip title="編集モード">
          <ToggleButton disabled={modeLocked || readOnly} value="edit" aria-label="編集">
            <EditIcon fontSize="small" />
          </ToggleButton>
        </Tooltip>
        <Tooltip title="Report モード" disableInteractive>
          <ToggleButton
            disabled={modeLocked}
            value="report"
            aria-label="Report"
          >
            <AssessmentIcon fontSize="small" />
          </ToggleButton>
        </Tooltip>
      </ToggleButtonGroup>
      {onOpenReport && (
        <Tooltip title="タイムラインの成功率レポート">
          <IconButton
            size="small"
            aria-label="成功率レポートを開く"
            onClick={onOpenReport}
          >
            <AssessmentIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      )}
      <Typography
        variant="caption"
        color="text.secondary"
        noWrap
        // The destination selector and both writer actions can fill a narrow
        // panel. Let the toolbar scroll without collapsing the document name.
        title={title}
        sx={{ flexShrink: 0, maxWidth: 'min(25vw, 28ch)' }}
      >
        {title}
      </Typography>
      {mode === 'edit' && (
        <Stack
          id={CODING_PANEL_WINDOW_CREATION_ACTIONS_ID}
          direction="row"
          spacing={0}
          alignItems="center"
          sx={{ flexShrink: 0 }}
        />
      )}
      <Box sx={{ flex: 1, minWidth: 0 }} />
      {recordingActions}
      {(mode === 'edit' || mode === 'report') && (
        <>
          <Tooltip title="保存">
            <span>
              <IconButton
                size="small"
                disabled={!canSave}
                onClick={onSave}
                aria-label="保存"
                sx={compactIconButtonSx}
              >
                <SaveIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="別名保存">
            <span>
              <IconButton
                size="small"
                disabled={!canSave}
                onClick={onSaveAs}
                aria-label="別名保存"
                sx={compactIconButtonSx}
              >
                <SaveAsIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
        </>
      )}
    </Stack>
  );
};
