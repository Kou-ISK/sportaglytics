import { ParallelReview } from './ParallelReview';
import { playlistSourceTitle } from '../domain/playlistSourceTitle';
import { PlaylistNoteEditor } from './PlaylistNoteEditor';
import { PlaylistAnglePickerView } from './PlaylistAnglePickerView';
import React from 'react';
import {
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import Edit from '@mui/icons-material/Edit';
import PlayArrow from '@mui/icons-material/PlayArrow';
import { useTheme } from '@mui/material/styles';
import type {
  ItemAnnotation,
  PlaylistItem,
  PlaylistAngle,
} from '../../../types/playlist/core';

type PlaylistClipInspectorProps = {
  item: PlaylistItem | null;
  annotation?: ItemAnnotation | null;
  width: number;
  onEditNote: (itemId: string) => void;
  onPause?: () => void;
  onPlay: (itemId: string) => void;
  onUpdateNote: (itemId: string, note: string) => void;
  onDefaultAngleChange?: (itemId: string, angle: PlaylistAngle) => void;
  onRelink?: (target: 'primary' | 'secondary') => void;
};

const formatTime = (value: number): string => {
  if (!Number.isFinite(value)) return '—';
  const minutes = Math.floor(value / 60);
  const seconds = value - minutes * 60;
  return `${minutes}:${seconds.toFixed(1).padStart(4, '0')}`;
};

export const PlaylistClipInspector = ({
  item,
  annotation,
  width,
  onEditNote,
  onPause,
  onPlay,
  onUpdateNote,
  onDefaultAngleChange,
  onRelink,
}: PlaylistClipInspectorProps): React.ReactElement => {
  const theme = useTheme();
  const annotationCount = annotation?.objects.length ?? 0;

  return (
    <Paper
      component="aside"
      square
      elevation={0}
      data-testid="playlist-clip-inspector"
      sx={{
        width,
        minWidth: 220,
        maxWidth: '45%',
        overflow: 'auto',
        bgcolor: theme.palette.background.paper,
        borderLeft: '1px solid',
        borderColor: theme.palette.divider,
        px: 1.5,
        py: 1,
        '@container playlist-review (max-width: 560px)': {
          width: '100%', minWidth: 0, maxWidth: 'none', minHeight: 0,
          boxSizing: 'border-box', flex: '0 0 clamp(66px, 32%, 170px)',
          borderLeft: 0, borderTop: 1, borderColor: 'divider',
        },
      }}
    >
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
        <Typography variant="overline" sx={{ flex: 1, letterSpacing: 1 }}>
          {item?.slide ? 'スライド詳細' : 'クリップ詳細'}
        </Typography>
        {item ? (
          <>
            <Tooltip title="クリップを再生">
              <IconButton
                size="small"
                aria-label="クリップを再生"
                onClick={() => onPlay(item.id)}
              >
                <PlayArrow fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="ノートを編集">
              <IconButton
                size="small"
                aria-label="ノートを編集"
                onClick={() => onEditNote(item.id)}
              >
                <Edit fontSize="small" />
              </IconButton>
            </Tooltip>
          </>
        ) : null}
      </Stack>

      {!item ? (
        <Typography variant="body2" color="text.secondary">
          クリップを選択すると詳細を表示します。
        </Typography>
      ) : item.slide ? (
        <Stack spacing={1}>
          <Typography variant="subtitle2">{item.slide.title}</Typography>
          <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{item.slide.body}</Typography>
          <Typography variant="caption">表示 {item.endTime} 秒</Typography>
        </Stack>
      ) : (
        <Stack spacing={1.25}>
          {item.parallelViews && onPause && <ParallelReview key={item.id} item={item} onPause={onPause} />}
          <Box>
            <Typography variant="subtitle2" noWrap title={playlistSourceTitle(item)}>
              {playlistSourceTitle(item)}
            </Typography>
            <Typography
              variant="technical"
              color="primary.main"
              sx={{
                display: 'block',
                mt: 0.75,
                p: 1,
                bgcolor: 'background.default',
                borderRadius: 0.5,
              }}
            >
              {formatTime(item.startTime)} – {formatTime(item.endTime)}
              {' · '}
              {(item.endTime - item.startTime).toFixed(1)}s
            </Typography>
          </Box>

          <Divider />
          {onDefaultAngleChange && (
            <PlaylistAnglePickerView
              value={item.defaultAngle ?? 'angle1'}
              hasSecondary={Boolean(item.videoSource2)}
              onChange={(angle) => onDefaultAngleChange(item.id, angle)}
            />
          )}
          <InspectorField label="ラベル">
            {item.labels?.length ? (
              <Stack direction="row" flexWrap="wrap" gap={0.5}>
                {item.labels.map((label) => (
                  <Chip
                    key={`${label.group ?? ''}-${label.name}`}
                    label={label.name}
                    size="small"
                  />
                ))}
              </Stack>
            ) : (
              <Typography variant="body2" color="text.secondary">
                なし
              </Typography>
            )}
          </InspectorField>
          <PlaylistNoteEditor
            key={`${item.id}:${item.note ?? ''}`}
            note={item.note ?? ''}
            onCommit={(note) => {
              if (note !== (item.note ?? '')) onUpdateNote(item.id, note);
            }}
          />
          <InspectorField label="プレゼンテーション">
            <Typography variant="body2">
              Freeze {annotation?.freezeDuration?.toFixed(1) ?? '0.0'}s
              {annotationCount ? ` · Drawing ${annotationCount}` : ''}
            </Typography>
          </InspectorField>
          <InspectorField label="映像">
            <Typography variant="body2" noWrap title={item.videoSource}>
              Angle 1: {item.videoSource || '未指定'}
              {item.videoSource2 ? ` · Angle 2: ${item.videoSource2}` : ''}
            </Typography>
            {onRelink &&
              (item.mediaReference ||
                /\.stpkg[/\\]/i.test(item.videoSource ?? '')) && (
                <Button size="small" onClick={() => onRelink('primary')}>
                  元パッケージを再接続…
                </Button>
              )}
            {onRelink &&
              (item.mediaReference2 ||
                /\.stpkg[/\\]/i.test(item.videoSource2 ?? '')) && (
                <Button size="small" onClick={() => onRelink('secondary')}>
                  アングル2の元パッケージを再接続…
                </Button>
              )}
          </InspectorField>
        </Stack>
      )}
    </Paper>
  );
};

const InspectorField = ({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): React.ReactElement => (
  <Box>
    <Typography
      variant="caption"
      color="text.secondary"
      sx={{ display: 'block' }}
    >
      {label}
    </Typography>
    {children}
  </Box>
);
