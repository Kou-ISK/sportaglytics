import React from 'react';
import { Button, Chip, Stack, Typography } from '@mui/material';
import {
  formatShortcutLabel,
  getKeyboardPlatform,
} from '../../../../utils/platformShortcut';
import {
  useReviewFlags,
  type ReviewFlagOptions,
} from '../hooks/useReviewFlags';
import { parseElectronKey } from '../../../../hooks/globalHotkeyUtils';

export function ReviewFlagBar(
  props: ReviewFlagOptions,
): React.ReactElement | null {
  const { target, mark } = useReviewFlags(props);
  if (!props.prefs?.enabled) return null;
  if (!target)
    return (
      <Typography variant="caption">
        この位置ではフラグを付けられません
      </Typography>
    );
  return (
    <Stack
      direction="row"
      alignItems="center"
      spacing={1}
      sx={{ overflowX: 'auto' }}
      aria-label="区間のフラグ"
    >
      {target.reviewFlags?.map((name) => (
        <Chip
          size="small"
          key={name}
          label={'⚑ ' + name}
          onDelete={() => mark(name, true)}
        />
      ))}
      {props.prefs.flags
        .filter((f) => !target.reviewFlags?.includes(f.name))
        .map(({ name, key }) => {
          const conflict =
            key &&
            props.reserved.some(
              (b) =>
                !b.disabled &&
                JSON.stringify(parseElectronKey(b.key)) ===
                  JSON.stringify(parseElectronKey(key)),
            );
          return (
            <Button
              size="small"
              sx={{ whiteSpace: 'nowrap', flexShrink: 0 }}
              key={name}
              onClick={() => mark(name)}
            >
              ⚐ {name}
              {key &&
                (conflict
                  ? '（キー競合）'
                  : ' · ' + formatShortcutLabel(key, getKeyboardPlatform()))}
            </Button>
          );
        })}
    </Stack>
  );
}
