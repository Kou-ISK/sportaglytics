import type { ReactElement } from 'react';
import Add from '@mui/icons-material/Add';
import Remove from '@mui/icons-material/Remove';
import { Box, Button, IconButton, Tooltip, Typography } from '@mui/material';

interface TimelineFooterProps {
  totalCount?: number;
  rowCount?: number;
  selectedCount?: number;
  zoomScale: number;
  canZoomOut: boolean;
  canZoomIn: boolean;
  onZoomOut: () => void;
  onZoomIn: () => void;
  playRef?: React.Ref<HTMLButtonElement>;
  onPlaySelection?: () => void;
  canPlaySelection?: boolean;
  onAddRow?: () => void;
}

export const TimelineFooter = ({
  totalCount,
  rowCount,
  selectedCount,
  zoomScale,
  canZoomOut,
  canZoomIn,
  onZoomOut,
  onZoomIn,
  onAddRow,
  playRef,
  onPlaySelection,
  canPlaySelection,
}: TimelineFooterProps): ReactElement => {
  return (
    <Box
      sx={{
        minHeight: 36,
        '@media (max-height: 360px)': { minHeight: 32, gap: 0.5 },
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 0.75,
        borderTop: 1,
        borderColor: 'divider',
        bgcolor: 'background.paper',
      }}
    >
      {onAddRow && (
        <Tooltip title="行を追加">
          <IconButton
            size="small"
            aria-label="行を追加"
            onClick={() => onAddRow()}
          >
            <Add fontSize="small" />
          </IconButton>
        </Tooltip>
      )}

      {rowCount !== undefined && (
        <Typography variant="caption" color="text.secondary">
          {rowCount} 行
        </Typography>
      )}
      {totalCount !== undefined && (
        <Typography variant="caption" color="text.secondary">
          {totalCount} 件
        </Typography>
      )}
      {!!selectedCount && (
        <Typography variant="caption" color="primary.main">
          {selectedCount} 件選択
        </Typography>
      )}
      {onPlaySelection && (
        <Button
          size="small"
          ref={playRef}
          disabled={!canPlaySelection}
          onClick={onPlaySelection}
          sx={{ whiteSpace: 'nowrap' }}
        >
          選択を再生
        </Button>
      )}
      <Box sx={{ flex: 1 }} />

      <Box
        role="group"
        aria-label="タイムラインの表示倍率"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.25,
          color: 'text.secondary',
        }}
      >
        <Tooltip title="タイムラインを縮小">
          <span>
            <IconButton
              size="small"
              aria-label="タイムラインを縮小"
              disabled={!canZoomOut}
              onClick={onZoomOut}
              sx={{ borderRadius: 0 }}
            >
              <Remove fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>

        <Typography
          variant="caption"
          aria-live="polite"
          sx={{
            minWidth: 56,
            px: 1,
            textAlign: 'center',
            color: 'text.secondary',
            fontVariantNumeric: 'tabular-nums',
            fontFamily: (theme) => theme.custom.typography.fontFamilyMono,
            userSelect: 'none',
          }}
        >
          {Math.round(zoomScale * 100)}%
        </Typography>

        <Tooltip title="タイムラインを拡大">
          <span>
            <IconButton
              size="small"
              aria-label="タイムラインを拡大"
              disabled={!canZoomIn}
              onClick={onZoomIn}
              sx={{ borderRadius: 0 }}
            >
              <Add fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
      </Box>
    </Box>
  );
};
