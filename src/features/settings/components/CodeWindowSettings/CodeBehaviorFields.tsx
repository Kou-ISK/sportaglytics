import {
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
} from '@mui/material';
import type { CodeGuards } from '../../../../types/settings/workingBehavior';

export function CodeBehaviorFields({
  value,
  change,
}: {
  value: CodeGuards;
  change: (value: CodeGuards) => void;
}) {
  return (
    <Stack spacing={1}>
      <TextField
        select
        size="small"
        label="記録中に受け取るラベル"
        value={value.labels}
        onChange={(e) =>
          change({ ...value, labels: e.target.value as CodeGuards['labels'] })
        }
      >
        <MenuItem value="allow">通常どおり受け取る</MenuItem>
        <MenuItem value="last">最後に押したコードのときだけ</MenuItem>
        <MenuItem value="blocked">すべて拒否</MenuItem>
      </TextField>
      <FormControlLabel
        label="全終了の対象から除外"
        control={
          <Switch
            checked={value.protect}
            onChange={(_, protect) => change({ ...value, protect })}
          />
        }
      />
      <FormControlLabel
        label="コード・収録モード開始時に行を作成"
        control={
          <Switch
            checked={value.populate}
            onChange={(_, populate) => change({ ...value, populate })}
          />
        }
      />
    </Stack>
  );
}
