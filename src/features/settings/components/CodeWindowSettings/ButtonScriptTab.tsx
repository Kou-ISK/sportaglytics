import React from 'react';
import {
  Checkbox,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from '@mui/material';

interface Props {
  identifier?: string;
  source?: string;
  nativeDraft?: boolean;
  showScriptOutput?: boolean;
  preview?: React.ReactNode;
  onChange: (
    ...change:
      | [field: 'scriptIdentifier' | 'scriptSource', value: string]
      | [field: 'showScriptOutput', value: boolean]
  ) => void;
}

// Textareas expose LF even for imported CRLF/CR files. Preserve the original
// bytes outside the edited span and use the existing convention for new lines.
function applyTextareaEdit(original: string, edited: string): string {
  if (!original.includes('\r')) return edited;
  const logical = original.replace(/\r\n?/g, '\n');
  if (logical === edited) return original;
  let start = 0;
  while (start < logical.length && logical[start] === edited[start]) start++;
  let suffix = 0;
  while (
    suffix < Math.min(logical.length, edited.length) - start &&
    logical[logical.length - 1 - suffix] === edited[edited.length - 1 - suffix]
  )
    suffix++;
  const offset = (n: number): number => {
    let i = 0;
    while (n-- > 0) i += original.startsWith('\r\n', i) ? 2 : 1;
    return i;
  };
  const end = offset(logical.length - suffix);
  const newline = original.match(/\r\n|[\r\n]/)?.[0] ?? '\n';
  return (
    original.slice(0, offset(start)) +
    edited.slice(start, edited.length - suffix).replace(/\n/g, newline) +
    original.slice(end)
  );
}

export const ButtonScriptTab: React.FC<Props> = ({
  identifier,
  source,
  nativeDraft = false,
  showScriptOutput = false,
  preview,
  onChange,
}) => (
  <Stack spacing={1.5} sx={{ minWidth: 0, pt: 1 }}>
    <TextField
      label="ボタンID"
      fullWidth
      size="small"
      value={identifier ?? ''}
      helperText="表示名とは別の、スクリプトから参照する名前です。"
      onChange={(e) => onChange('scriptIdentifier', e.target.value)}
    />
    <TextField
      label="スクリプト"
      fullWidth
      multiline
      minRows={5}
      maxRows={12}
      value={source ?? ''}
      slotProps={{
        htmlInput: {
          spellCheck: false,
          autoCapitalize: 'off',
          autoCorrect: 'off',
        },
      }}
      onChange={(e) =>
        onChange(
          'scriptSource',
          applyTextareaEdit(source ?? '', e.target.value),
        )
      }
      sx={{ '& textarea': { fontFamily: 'ui-monospace, monospace' } }}
    />
    {!nativeDraft && preview}
    {!nativeDraft && (
      <FormControlLabel
        control={
          <Checkbox
            size="small"
            checked={showScriptOutput}
            onChange={(event) =>
              onChange('showScriptOutput', event.target.checked)
            }
          />
        }
        label="コード画面に SHOW の出力を表示"
      />
    )}
    <Typography
      variant="caption"
      color="text.secondary"
      sx={{ overflowWrap: 'anywhere' }}
    >
      {nativeDraft ? (
        'コード・ラベルモードで対応する命令だけを扱います。未対応の命令が含まれる場合、このボタンのスクリプトは実行されません。'
      ) : (
        <>
          名前参照の例：<code>{'RENAME #"team" + " スクラム"'}</code>
          <br />
          コードの件数表示例：<code>SHOW COUNT INSTANCES WHERE ROW = ($THIS_BUTTON)</code>
          <br />
          Sportscode
          の全命令には対応していません。
        </>
      )}
    </Typography>
  </Stack>
);
