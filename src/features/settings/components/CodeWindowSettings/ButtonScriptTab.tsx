import { applyTextareaEdit } from '../../../../shared/codeWindowScript/textareaEdit';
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
    {preview}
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
          コードの件数表示例：
          <code>SHOW COUNT INSTANCES WHERE ROW = ($THIS_BUTTON)</code>
          <br />
          別のコードの開始に連動する例：
          <code>{'IF (BUTTON #"start" STATE=1, PUSH BUTTON DOWN)'}</code>
          <br />
          自作の窓ではリンクのないボタンに設定します。開始時のラベルはコード自身の
          ID で指定します。
          <br />
          <code style={{ whiteSpace: 'pre-wrap' }}>
            {
              '$v="左"\nIF (BUTTON #"mark" STATE=1, ADD LABEL "位置":$v WITH ID "side")'
            }
          </code>
          <br />
          Sportscode の全命令には対応していません。
        </>
      )}
    </Typography>
  </Stack>
);
