import { useState, type ReactElement } from 'react';
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Typography,
} from '@mui/material';
import type { ChartSource } from '../components/Controls/domain/aggregateChart';

export function ReportSources({
  options,
  selected,
  apply,
  busy,
}: {
  options: ChartSource[];
  selected: ChartSource[];
  apply: (next: ChartSource[]) => void;
  busy: boolean;
}): ReactElement {
  const [draft, edit] = useState<Set<ChartSource>>();
  const cancel = () => edit(undefined);
  return (
    <>
      <Button disabled={busy} onClick={() => edit(new Set(selected))}>
        集計対象を選択（{selected.length}/{options.length}）
      </Button>
      {draft && (
        <Dialog
          open
          fullWidth
          onClose={cancel}
          aria-labelledby="report-targets"
        >
          <DialogTitle id="report-targets">集計するタイムライン</DialogTitle>
          <DialogContent dividers>
            <Typography>
              選択したタイムラインで件数・割合・グラフを集計します。アングルは別の試合として数えません。
            </Typography>
            <Stack direction="row">
              <Button onClick={() => edit(new Set(options))}>すべて選択</Button>
              <Button onClick={() => edit(new Set())}>すべて解除</Button>
            </Stack>
            <Stack>
              {options.map((source, index) => (
                <FormControlLabel
                  key={index}
                  label={
                    source.title +
                    (source.pkg.angles.length ? '' : '（集計のみ）')
                  }
                  control={
                    <Checkbox
                      checked={draft.has(source)}
                      onChange={(_, on) => {
                        const next = new Set(draft);
                        if (on) next.add(source);
                        else next.delete(source);
                        edit(next);
                      }}
                    />
                  }
                />
              ))}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={cancel}>キャンセル</Button>
            <Button
              disabled={!draft.size}
              onClick={() => {
                const next = options.filter((s) => draft.has(s));
                if (next.length) apply(next);
                cancel();
              }}
            >
              選択を適用（{draft.size}件）
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  );
}
