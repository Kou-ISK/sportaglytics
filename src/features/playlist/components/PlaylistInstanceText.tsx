import { Box, Typography } from '@mui/material';
import { useMemo, type ReactElement } from 'react';
import { mediaChromeSx } from '../../../design-system/mediaChrome';
import { formatOverlayLines } from '../../../shared/clipExport/clipExportTextLayout';
import { DEFAULT_CLIP_EXPORT_OVERLAY_SETTINGS } from '../../../shared/clipExport/clipExportTypes';
import type { PlaylistItem, PlaylistRow } from '../../../types/playlist/core';
import { buildPlaylistTextClips } from '../utils/playlistClipExportBuilder';

export interface PlaylistInstanceSource {
  items: PlaylistItem[];
  rows: PlaylistRow[];
  item: PlaylistItem;
}

/** Playback and export use the same Organizer titles. Export choices remain independent. */
export const PlaylistInstanceText = ({
  item, items, rows,
}: PlaylistInstanceSource): ReactElement | null => {
  const lines = useMemo(() => {
    const [clip] = buildPlaylistTextClips([item], items, rows);
    return clip ? formatOverlayLines(clip, DEFAULT_CLIP_EXPORT_OVERLAY_SETTINGS) : [];
  }, [item, items, rows]);
  if (!lines.length) return null;
  return (
    <Box
      role="group"
      aria-label="映像の場面テキスト"
      sx={[mediaChromeSx, {
        position: 'absolute', top: 8, left: 8, maxWidth: '90%', maxHeight: '45%',
        pointerEvents: 'none', px: 1, py: 0.5, overflow: 'hidden',
      }]}
    >
      {lines.map(({ text, isBold }, index) => (
        <Typography key={index} variant={isBold ? 'subtitle2' : 'body2'}
          sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {text}
        </Typography>
      ))}
    </Box>
  );
};
