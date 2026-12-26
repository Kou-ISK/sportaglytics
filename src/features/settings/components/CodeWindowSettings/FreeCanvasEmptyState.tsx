import React from 'react';
import { Box, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';

export const FreeCanvasEmptyState = () => {
  return (
    <Box
      sx={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        textAlign: 'center',
        color: 'text.disabled',
      }}
    >
      <AddIcon sx={{ fontSize: 48, opacity: 0.5 }} />
      <Typography variant="body2">空白を右クリック → ボタンを追加</Typography>
      <Typography
        variant="caption"
        display="block"
        sx={{ mt: 1, whiteSpace: 'pre-line' }}
      >
        {`ボタン間のリンク作成:
Control + ドラッグ → 排他（紫）
Control + Option + ドラッグ → コードを開始（緑）
Control + Shift + ドラッグ → コードを停止（赤）`}
      </Typography>
    </Box>
  );
};
