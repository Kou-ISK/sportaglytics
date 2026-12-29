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
import { reportProjection } from '../components/Controls/domain/reportProjection';
import { collectReportMetrics } from '../components/Controls/domain/reportMetrics';
import { MetricDisplay } from './ReportMetricCard';
import { ChartOptions } from './ReportChart';
import {
  sameChartView,
  isReportChartView,
  type ReportChartView,
} from '../../../types/settings/reportChartView';
import { ReportEvidence } from './InstanceCountReport';

interface Edit {
  id: string;
  documentId: string;
  timeline?: string;
  source: string;
  view?: ReportChartView;
}

/** Trial runs never enter the live coding layout. Re-resolve the complete
 * draft so references, duplicate IDs and link restrictions match Report. */
export function ReportFormulaEditor({
  observerSource,
  initial,
  layout,
  source,
  onClose,
  onApply,
}: {
  observerSource?: CodeWindowLayout;
  initial: Edit;
  layout: CodeWindowLayout;
  source: TimelineWindowSyncPayload;
  onClose: () => void;
  onApply: (next: CodeWindowLayout) => void;
}): ReactElement {
  const [view, change] = useState(initial.view);
  const original = layout.buttons.find((b) => b.id === initial.id);
  const [text, setText] = useState(initial.source);
  const [tested, setTested] = useState<string>();
  const current =
    source.documentId === initial.documentId &&
    source.frontTimelineName === initial.timeline &&
    original?.scriptSource === initial.source &&
    sameChartView(original.reportChartView, initial.view);
  const groups = useMemo(
    () =>
      [
        ...new Set(
          source.timeline.flatMap((scene) =>
            (scene.labels ?? []).flatMap((l) =>
              l.group?.trim() && l.group.length <= 128 ? [l.group] : [],
            ),
          ),
        ),
      ].sort(),
    [source.timeline],
  );
  const trial = useMemo(() => {
    if (!current || tested === undefined || tested !== text) return;
    if (!reportProjection(layout, observerSource).metrics?.has(initial.id)) return;
    const next = {
      ...layout,
      buttons: layout.buttons.map((b) =>
        b.id === initial.id ? { ...b, scriptSource: tested } : b,
      ),
    };
    const projection = reportProjection(next, observerSource);
    const metric = projection.metrics?.get(initial.id);
    if (!metric || !projection.unavailable.has(initial.id)) return;
    // Recording timers also appear in document order, even with a single
    // Report metric. Its first result may belong to a different button.
    const result = collectReportMetrics(
      { ...projection, metrics: new Map([[initial.id, metric]]) },
      source.timeline, false, source.rows,
    ).find((item) => item.buttonId === initial.id);
    if (!result) return;
    const chart = !!metric.chart;
    const selected = chart ? view : undefined;
    const counts = !!result.points?.[0]?.display.endsWith('件');
    const valid =
      !selected ||
      (isReportChartView(selected) &&
        (counts || (!selected.categoryGroup && selected.style !== 'heatMap')));
    for (const button of next.buttons) {
      if (button.id !== initial.id) continue;
      if (selected) button.reportChartView = selected;
      else delete button.reportChartView;
    }
    return { next, result, chart, selected, valid, counts };
  }, [current, initial.id, layout, observerSource, tested, text, source.timeline, source.rows, view]);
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
            helperText="合計時間、平均、割合、CHART の系列を試算できます。適用後にコードウィンドウを保存してください。"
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
              {trial.chart && (
                <ChartOptions
                  observed={original?.nativeOrigin?.chartRaw}
                  view={view}
                  change={change}
                  counts={trial.counts}
                  groups={groups}
                />
              )}
              {trial.valid ? (
                <MetricDisplay
                  source={source}
                  result={{ ...trial.result, chartView: trial.selected }}
                />
              ) : (
                <Alert severity="warning">
                  件数の系列で軸を設定してください。ヒートマップには異なる2グループが必要です。
                </Alert>
              )}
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
          disabled={
            !trial?.valid ||
            (text === initial.source && sameChartView(view, initial.view))
          }
          onClick={() => trial && onApply(trial.next)}
        >
          式を適用
        </Button>
      </DialogActions>
    </Dialog>
  );
}
