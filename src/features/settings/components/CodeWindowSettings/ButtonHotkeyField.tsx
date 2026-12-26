import { workingKeyLabel } from '../../../../types/settings/workingShortcut';
import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material';
import KeyboardIcon from '@mui/icons-material/Keyboard';
import DeleteIcon from '@mui/icons-material/Delete';
import { copiedShortcutLabel } from '../../../../types/settings/archivedRecordingShortcut';
import type { CodeWindowButton } from '../../../../types/settings/coreTypes';
import {
  capturePortableShortcut,
  formatShortcutLabel,
  getKeyboardPlatform,
} from '../../../../utils/platformShortcut';

interface ButtonHotkeyFieldProps {
  button: Pick<CodeWindowButton, 'type' | 'hotkey' | 'nativeOrigin' | 'workingShortcut' | 'copiedRecordingKey' | 'copiedShortcutEvent'>;
  hint?: string;
  issue?: string;
  onAssign: (value: string | undefined) => void;
}

type Capture = 'idle' | 'listening' | 'Delete' | 'Backspace';

export function ButtonHotkeyField({
  button,
  hint,
  issue,
  onAssign,
}: ButtonHotkeyFieldProps): React.ReactElement {
  const [capture, setCapture] = useState<Capture>('idle');
  const active = capture !== 'idle';
  const platform = getKeyboardPlatform();
  const label = button.type === 'native' ? workingKeyLabel(button, platform) : button.hotkey
    ? formatShortcutLabel(button.hotkey, platform)
    : copiedShortcutLabel(button);
  const confirmClear = capture === 'Delete' || capture === 'Backspace';
  const assign = (value?: string): void => {
    setCapture('idle');
    onAssign(value);
  };

  // Keep capture on the focused control. A window listener also receives
  // keystrokes after a tab switch or a click in the name/script field.
  const handleKey = (event: React.KeyboardEvent<HTMLButtonElement>): void => {
    if (!active) return;
    const key = event.nativeEvent;
    event.stopPropagation();
    if (
      key.isComposing ||
      key.keyCode === 229 ||
      key.getModifierState('AltGraph') ||
      !key.key ||
      ['Dead', 'Process', 'Unidentified'].includes(key.key)
    ) {
      setCapture('listening');
      return;
    }
    event.preventDefault();
    if (key.repeat || ['Meta', 'Control', 'Alt', 'Shift'].includes(key.key))
      return;
    const plain = !key.ctrlKey && !key.metaKey && !key.altKey && !key.shiftKey;
    if (plain && key.key === 'Escape') {
      setCapture('idle');
      return;
    }
    if (plain && label && (key.key === 'Delete' || key.key === 'Backspace')) {
      if (capture === key.key) assign();
      else setCapture(key.key);
      return;
    }
    assign(capturePortableShortcut(key, platform));
  };

  return (
    <>
      <Typography variant="subtitle2" sx={{ mb: 1 }}>
        ホットキー
      </Typography>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: 'block', mb: 1 }}
      >
        {hint ?? 'このボタンだけに設定します。解除は Delete を2回、キャンセルは Esc。'}
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
        <Box
          component="button"
          type="button"
          aria-label="ホットキーを設定"
          aria-pressed={active}
          onClick={(event) => {
            event.currentTarget.focus();
            setCapture('listening');
          }}
          onBlur={() => setCapture('idle')}
          onKeyDown={handleKey}
          sx={{
            flex: 1,
            color: 'inherit',
            textAlign: 'left',
            p: 1.5,
            border: '1px solid',
            borderColor: active ? 'error.main' : 'divider',
            borderRadius: 1,
            backgroundColor: active ? 'action.selected' : 'background.paper',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            '&:hover': { borderColor: 'primary.main' },
          }}
        >
          <KeyboardIcon fontSize="small" color={active ? 'error' : 'action'} />
          <Typography
            component="span"
            variant="body2"
            aria-live="polite"
            sx={{ fontFamily: 'monospace' }}
          >
            {confirmClear
              ? `もう一度 ${capture} で解除`
              : active
                ? 'キーを押してください...'
                : label || '未設定'}
          </Typography>
        </Box>
        {label && (
          <Tooltip title="ホットキーをクリア">
            <IconButton
              aria-label="ホットキーをクリア"
              size="small"
              onClick={() => assign()}
            >
              <DeleteIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>
      {active && (
        <Box onMouseDown={(event) => event.preventDefault()}>
          <Button size="small" onClick={() => assign('Escape')}>
            Esc を割り当てる
          </Button>
          {confirmClear && (
            <Button size="small" onClick={() => assign(capture)}>
              {capture} を割り当てる
            </Button>
          )}
        </Box>
      )}
      {issue && (
        <Alert severity="warning" sx={{ mt: 1 }}>
          {issue}
        </Alert>
      )}
    </>
  );
}
