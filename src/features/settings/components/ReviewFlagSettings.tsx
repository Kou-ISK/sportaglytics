import React from 'react';
import {
  Button,
  FormControlLabel,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import {
  isFlagKey,
  type FlagPreferences,
} from '../../../types/settings/reviewFlags';
import type { HotkeyConfig } from '../../../types/settings/coreTypes';
import { isFlagName } from '../../../types/timeline/reviewFlags';
import { ButtonHotkeyField } from './CodeWindowSettings/ButtonHotkeyField';
import { getHotkeyConflictWarning } from './hotkeySettings.utils';

export function flagSettingIssues(
  value: FlagPreferences,
  reserved: HotkeyConfig[],
): (string | null)[] {
  const hotkeys = [
    ...reserved.filter((key) => !key.disabled),
    ...value.flags.flatMap(({ name, key }, i) =>
      key ? [{ id: 'review-flag-' + i, key, label: name }] : [],
    ),
  ];
  return value.flags.map(({ name, key }, i) => {
    if (
      !isFlagName(name) ||
      value.flags.some(
        (f, j) =>
          j !== i &&
          f.name.normalize('NFKC').toLowerCase() ===
            name.normalize('NFKC').toLowerCase(),
      )
    )
      return '重複しない名前を96文字以内で入力してください。前後の空白は使用できません。';
    if (!key) return null;
    if (!isFlagKey(key)) return 'このキーはフラグには使えません。';
    return getHotkeyConflictWarning({
      keyCombo: key,
      editingId: 'review-flag-' + i,
      hotkeys,
    });
  });
}

export function ReviewFlagSettings({
  value,
  change,
  issues,
}: {
  value: FlagPreferences;
  change: (prefs: FlagPreferences) => void;
  issues: (string | null)[];
}): React.ReactElement {
  const { flags, enabled } = value;
  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <FormControlLabel
        control={
          <Switch
            checked={enabled}
            onChange={(_, checked) => change({ ...value, enabled: checked })}
          />
        }
        label="映像レビューのフラグを有効にする"
      />
      <Typography variant="body2" color="text.secondary">
        再生画面で現在の区間に目印を付けます。既存のコードや再生キーを優先します。登録名の変更・削除後も、付けた目印は元の名前で残ります。
      </Typography>
      {flags.map((flag, i) => (
        <Stack key={i} spacing={1} sx={{ my: 2 }}>
          <TextField
            label="フラグ名"
            size="small"
            value={flag.name}
            onChange={(e) =>
              change({
                ...value,
                flags: flags.map((f, j) =>
                  j === i ? { ...f, name: e.target.value } : f,
                ),
              })
            }
          />
          <ButtonHotkeyField
            button={{ type: 'inactive', hotkey: flag.key }}
            issue={issues[i] ?? undefined}
            hint="未設定でもクリックで付けられます。解除は Delete を2回、キャンセルは Esc。"
            onAssign={(key) =>
              change({
                ...value,
                flags: flags.map((f, j) => (j === i ? { ...f, key } : f)),
              })
            }
          />
          <Button
            onClick={() =>
              change({ ...value, flags: flags.filter((_, j) => i !== j) })
            }
          >
            設定から削除
          </Button>
        </Stack>
      ))}
      <Button
        onClick={() => change({ ...value, flags: [...flags, { name: '' }] })}
      >
        フラグを追加
      </Button>
    </Paper>
  );
}
