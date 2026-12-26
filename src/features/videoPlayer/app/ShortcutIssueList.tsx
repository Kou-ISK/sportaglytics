import React from 'react';
import { Box, Button } from '@mui/material';
import type { CodeWindowButton } from '../../../types/settings/coreTypes';

interface Props {
  buttons: CodeWindowButton[];
  issues: ReadonlyMap<string, string>;
  inspect: (button: CodeWindowButton) => void;
}

export function ShortcutIssueList({
  buttons,
  issues,
  inspect,
}: Props): React.ReactElement | null {
  if (!issues.size) return null;
  return (
    <Box
      component="details"
      sx={{ px: 1.5, pt: 1, maxHeight: 150, overflow: 'auto', flexShrink: 0 }}
    >
      <summary>記録前に確認するキー割当（{issues.size}件）</summary>
      {buttons.map((button, index) => {
        const message = issues.get(button.id);
        if (!message) return null;
        return (
          <Button
            key={button.id}
            size="small"
            sx={{
              display: 'block',
              textAlign: 'left',
              overflowWrap: 'anywhere',
              textTransform: 'none',
            }}
            onClick={() => inspect(button)}
          >
            {index + 1}. {message}
          </Button>
        );
      })}
    </Box>
  );
}
