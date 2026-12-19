import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useMemo, useState, type ReactElement } from 'react';
import { applyTextareaEdit } from '../../../shared/codeWindowScript/textareaEdit';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import type { CodeWindowLayout } from '../../../types/settings/coreTypes';
import { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';
import { collectReportMetrics } from '../components/Controls/domain/reportMetrics';
import { ReportEvidence } from './InstanceCountReport';

interface Edit {
  id: string;
  documentId: string;
  timeline?: string;
  source: string;
}

/** Trial runs never enter the live coding layout. Re-resolve the complete
 * draft so references, duplicate IDs and link restrictions match Report. */
export function ReportFormulaEditor({
  initial,
  layout,
  source,
  onClose,
  onApply,
}: {
  initial: Edit;
  layout: CodeWindowLayout;
  source: TimelineWindowSyncPayload;
  onClose: () => void;
  onApply: (next: CodeWindowLayout) => void;
}): ReactElement {
  const [text, setText] = useState(initial.source);
  const [tested, setTested] = useState<string>();
  const current =
    source.documentId === initial.documentId &&
    source.frontTimelineName === initial.timeline &&
    layout.buttons.find((b) => b.id === initial.id)?.scriptSource ===
      initial.source;
  const trial = useMemo(() => {
    if (!current || tested === undefined || tested !== text) return;
    if (!resolveRecordingLayout(layout).metrics?.has(initial.id)) return;
    const next = {
      ...layout,
      buttons: layout.buttons.map((b) =>
        b.id === initial.id ? { ...b, scriptSource: tested } : b,
      ),
    };
    const projection = resolveRecordingLayout(next);
    const metric = projection.metrics?.get(initial.id);
    if (!metric || !projection.unavailable.has(initial.id)) return;
    const [result] = collectReportMetrics(
      { ...projection, metrics: new Map([[initial.id, metric]]) },
      source.timeline,
    );
    if (result) return { next, result };
  }, [current, initial.id, layout, tested, text, source.timeline]);
  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      aria-label="集計式を編集"
    >
      <DialogTitle>集計式を編集</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={1.5}>
          <Typography variant="body2">
            対象 · {source.frontTimelineName || '表示中のタイムライン'}
          </Typography>
          <TextField
            multiline
            minRows={4}
            maxRows={10}
            fullWidth
            label="集計スクリプト"
            value={text}
            disabled={!current}
            slotProps={{
              htmlInput: {
                spellCheck: false,
                autoCapitalize: 'off',
                autoCorrect: 'off',
              },
            }}
            onChange={(event) => {
              setText(applyTextareaEdit(text, event.target.value));
              setTested(undefined);
            }}
            helperText="合計時間、平均、割合などを試算できます。適用後にコードウィンドウを保存してください。"
          />
          {!current ? (
            <Alert severity="warning">
              対象が変わりました。閉じて開き直してください。
            </Alert>
          ) : (
            <Button variant="outlined" onClick={() => setTested(text)}>
              試算する
            </Button>
          )}
          {current && tested !== undefined && !trial && (
            <Alert severity="warning">
              この集計式を実行できません。対応する命令、ボタンID、リンクを確認してください。
            </Alert>
          )}
          {trial && (
            <Stack spacing={1}>
              <Typography component="output" variant="h6">
                {trial.result.display}
              </Typography>
              {trial.result.inputs.map((input, i) => (
                <Stack key={i} spacing={0.5}>
                  {input.row &&
                    !source.rows.some((r) => r.name === input.row) &&
                    !source.timeline.some(
                      (s) => s.actionName === input.row,
                    ) && (
                      <Alert severity="info">
                        対象に行「{input.row}」がありません。
                      </Alert>
                    )}
                  <ReportEvidence preview result={input} source={source} />
                </Stack>
              ))}
            </Stack>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>キャンセル</Button>
        <Button
          variant="contained"
          disabled={!trial || text === initial.source}
          onClick={() => trial && onApply(trial.next)}
        >
          式を適用
        </Button>
      </DialogActions>
    </Dialog>
  );
}
