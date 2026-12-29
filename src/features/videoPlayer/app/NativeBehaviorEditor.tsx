import { useState } from 'react';
import {
  Alert,
  Button,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { CodeBehaviorFields } from '../../settings/components/CodeWindowSettings/CodeBehaviorFields';
import {
  validDuration,
  type WorkingBehavior,
  type CodeBehavior,
} from '../../../types/settings/workingBehavior';

type NativeSetting = CodeBehavior | { before: boolean };
export function NativeBehaviorEditor({
  original,
  current,
  apply,
}: {
  original?: NativeSetting;
  current?: WorkingBehavior;
  apply: (value: NativeSetting | undefined) => boolean;
}) {
  const initial =
    current && ('lead' in current || 'before' in current) ? current : original;
  const [error, setError] = useState(false);
  const save = (value: NativeSetting | undefined) => setError(!apply(value));
  if (!initial) return null;
  return (
    <Stack spacing={1} sx={{ mb: 1 }}>
      {original ? (
        <details>
          <summary>作業用の記録設定{current ? '（変更あり）' : ''}</summary>
          <Typography variant="caption">
            適用すると、変更は作業用 STCW にだけ保存されます。
          </Typography>
          {'before' in initial ? (
            <FormControlLabel
              label="連動するコードの停止前にラベルを適用"
              control={
                <Switch
                  checked={initial.before}
                  onChange={(_, before) => save({ before })}
                />
              }
            />
          ) : (
            <Timing initial={initial} save={save} />
          )}
        </details>
      ) : (
        <Alert severity="warning">
          原本との照合または記録条件を確認できないため、この設定を使用できません。
        </Alert>
      )}
      {current && (
        <Button size="small" onClick={() => save(undefined)}>
          記録設定を原本に戻す
        </Button>
      )}
      {error && (
        <Alert severity="warning">
          この設定は適用できません。リンクと記録条件を確認してください。
        </Alert>
      )}
    </Stack>
  );
}

function Timing({
  initial,
  save,
}: {
  initial: CodeBehavior;
  save: (value: CodeBehavior) => void;
}) {
  const [lead, setLead] = useState(String(initial.lead));
  const [lag, setLag] = useState(
    initial.lag === null ? '' : String(initial.lag),
  );
  const [automatic, setAutomatic] = useState(initial.lag !== null);
  const [extend, setExtend] = useState(initial.extend);
  const [flags, setFlags] = useState({
    labels: initial.labels,
    protect: initial.protect,
    populate: initial.populate,
  });
  const badLead = !lead.trim() || !validDuration(Number(lead));
  const badLag = automatic && (!validDuration(Number(lag)) || Number(lag) <= 0);
  return (
    <Stack spacing={1} sx={{ mt: 1 }}>
      <TextField
        size="small"
        label="作業用の開始前秒数"
        type="number"
        value={lead}
        slotProps={{ htmlInput: { min: 0, max: 600, step: 'any' } }}
        onChange={(e) => setLead(e.target.value)}
        error={badLead}
        helperText="0〜600 秒"
      />
      <FormControlLabel
        label="押下から指定秒後に自動終了"
        control={
          <Switch checked={automatic} onChange={(_, v) => setAutomatic(v)} />
        }
      />
      {automatic && (
        <>
          <TextField
            size="small"
            label="作業用の自動終了秒数"
            type="number"
            value={lag}
            slotProps={{ htmlInput: { min: 0, max: 600, step: 'any' } }}
            onChange={(e) => setLag(e.target.value)}
            error={badLag}
            helperText="0 より大きく 600 秒まで"
          />
          <FormControlLabel
            label="期限前の再押下で延長"
            control={
              <Switch checked={extend} onChange={(_, v) => setExtend(v)} />
            }
          />
        </>
      )}
      <CodeBehaviorFields value={flags} change={setFlags} />
      <Button
        disabled={badLead || badLag}
        onClick={() =>
          save({
            ...flags,
            lead: Number(lead),
            lag: automatic ? Number(lag) : null,
            extend: automatic && extend,
          })
        }
      >
        記録設定を適用
      </Button>
    </Stack>
  );
}
