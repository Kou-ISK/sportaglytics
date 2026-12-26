import React from 'react';
import { Box, Chip, Divider, TextField, Typography } from '@mui/material';
import type { CodeWindowButton } from '../../../../types/settings/coreTypes';
import { DEFAULT_BUTTON_HEIGHT, DEFAULT_BUTTON_WIDTH } from './utils';

type ButtonLayoutTabProps = {
  button: CodeWindowButton;
  canvasWidth: number;
  canvasHeight: number;
  onNumberChange: (
    field: keyof CodeWindowButton,
    value: string,
    min: number,
    max: number,
  ) => void;
  onChange: (field: keyof CodeWindowButton, value: unknown) => void;
};

export const ButtonLayoutTab = ({
  button,
  canvasWidth,
  canvasHeight,
  onNumberChange,
  onChange,
}: ButtonLayoutTabProps) => {
  // A resize anchors the existing top-left corner, not the canvas origin.
  const maxWidth = Math.max(Number.EPSILON, canvasWidth - button.x);
  const maxHeight = Math.max(Number.EPSILON, canvasHeight - button.y);
  const minWidth = Math.min(DEFAULT_BUTTON_WIDTH / 2, maxWidth);
  const minHeight = Math.min(DEFAULT_BUTTON_HEIGHT / 2, maxHeight);
  const maxX = Math.max(0, canvasWidth - button.width);
  const maxY = Math.max(0, canvasHeight - button.height);
  return (
    <>
      <Typography variant="subtitle2" sx={{ mb: 1 }}>
        位置 (px){button.nativeOrigin?.frameIsLocked ? '（固定）' : ''}
      </Typography>

      <Box sx={{ display: 'flex', gap: 1, mb: 2 }}>
        <TextField
          size="small"
          label="X"
          disabled={Boolean(button.nativeOrigin?.frameIsLocked)}
          type="number"
          value={button.x}
          onChange={(event) => onNumberChange('x', event.target.value, 0, maxX)}
          inputProps={{ min: 0, max: maxX, step: 10 }}
          sx={{ flex: 1 }}
        />
        <TextField
          size="small"
          label="Y"
          disabled={Boolean(button.nativeOrigin?.frameIsLocked)}
          type="number"
          value={button.y}
          onChange={(event) => onNumberChange('y', event.target.value, 0, maxY)}
          inputProps={{ min: 0, max: maxY, step: 10 }}
          sx={{ flex: 1 }}
        />
      </Box>

      <Divider sx={{ my: 2 }} />

      <Typography variant="subtitle2" sx={{ mb: 1 }}>
        サイズ (px)
      </Typography>

      <Box sx={{ display: 'flex', gap: 1, mb: 2 }}>
        <TextField
          size="small"
          label="幅"
          type="number"
          value={button.width}
          onChange={(event) =>
            onNumberChange('width', event.target.value, minWidth, maxWidth)
          }
          inputProps={{
            min: minWidth,
            max: maxWidth,
            step: 10,
          }}
          sx={{ flex: 1 }}
        />
        <TextField
          size="small"
          label="高さ"
          type="number"
          value={button.height}
          onChange={(event) =>
            onNumberChange('height', event.target.value, minHeight, maxHeight)
          }
          inputProps={{
            min: minHeight,
            max: maxHeight,
            step: 10,
          }}
          sx={{ flex: 1 }}
        />
      </Box>

      <Typography variant="subtitle2" sx={{ mb: 1 }}>
        クイックサイズ
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
        {[
          { label: '小', width: 80, height: 32 },
          {
            label: '標準',
            width: DEFAULT_BUTTON_WIDTH,
            height: DEFAULT_BUTTON_HEIGHT,
          },
          { label: '大', width: 140, height: 50 },
          { label: 'ワイド', width: 180, height: 40 },
          { label: '正方形', width: 80, height: 80 },
        ].map((preset) => (
          <Chip
            key={preset.label}
            label={preset.label}
            size="small"
            disabled={preset.width > maxWidth || preset.height > maxHeight}
            onClick={() => {
              onChange('width', preset.width);
              onChange('height', preset.height);
            }}
            variant={
              button.width === preset.width && button.height === preset.height
                ? 'filled'
                : 'outlined'
            }
            color={
              button.width === preset.width && button.height === preset.height
                ? 'primary'
                : 'default'
            }
            sx={{ cursor: 'pointer' }}
          />
        ))}
      </Box>
    </>
  );
};
