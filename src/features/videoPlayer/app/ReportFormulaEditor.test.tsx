// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import type { CodeWindowLayout } from '../../../types/settings/coreTypes';
import { sendTimelineWindowCommand } from './gateways/timelineWindowGateway';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from '../components/Controls/gateways/codeWindowRuntimeFileGateway';
import { normalizeCodingPanel } from '../../../types/settings/codingPanelNormalizers';
import { ReportMetricCard } from './ReportMetricCard';
import { collectReportMetrics } from '../components/Controls/domain/reportMetrics';
import { ReportFormulaEditor } from './ReportFormulaEditor';
import { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';

vi.mock('./gateways/timelineWindowGateway', () => ({
  sendTimelineWindowCommand: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const official =
  '$b = length instances where row = "Building"\nSHOW TIMER ($b,0)';
const initial = {
  id: 'time',
  documentId: 'match',
  timeline: 'First',
  source: 'SHOW LENGTH INSTANCES WHERE ROW = "Old"',
};
const layout: CodeWindowLayout = {
  id: 'cw',
  name: 'Example',
  canvasWidth: 200,
  canvasHeight: 100,
  buttons: [
    {
      id: 'time',
      type: 'action',
      name: 'Time',
      hotkey: 'k',
      x: 0,
      y: 0,
      width: 50,
      height: 24,
      scriptSource: initial.source,
    },
    {
      id: 'row',
      type: 'action',
      name: 'Building',
      scriptIdentifier: 'row',
      x: 80,
      y: 0,
      width: 60,
      height: 24,
    },
  ],
};
const source: TimelineWindowSyncPayload = {
  documentId: 'match',
  frontTimelineName: 'First',
  syncVersion: 1,
  selectionRequestId: null,
  timeline: ['Building', 'Old', 'Building'].map((actionName, i) => ({
    id: String(i),
    actionName,
    startTime: i * 3,
    endTime: i * 3 + 2,
    memo: '',
  })),
  rows: [],
  maxSec: 12,
  currentTime: 0,
  isPlaying: false,
  playbackRate: 1,
  selectedIds: [],
  teamNames: [],
  videoSources: [],
  hotkeys: [],
  updatedAt: 0,
};
const fill = (value: string) =>
  fireEvent.change(screen.getByRole('textbox'), { target: { value } });
const run = () => fireEvent.click(screen.getByText('試算する'));
const apply = () => fireEvent.click(screen.getByText('式を適用'));
function mount() {
  const props = { initial, layout, source, onApply: vi.fn(), onClose: vi.fn() };
  const { rerender } = render(<ReportFormulaEditor {...props} />);
  return {
    ...props,
    update: (changes: Partial<typeof props>) =>
      rerender(<ReportFormulaEditor {...props} {...changes} />),
  };
}

it('uses Hudl Building as entered, refreshes the trial and commits only the tested script by ID', () => {
  const { update, onApply } = mount();
  fill(official);
  apply();
  expect(onApply).not.toHaveBeenCalled();
  run();
  expect(screen.getByText('0:00:04')).toBeTruthy();
  expect(screen.queryByText('プレイリストに追加')).toBeNull();
  expect(sendTimelineWindowCommand).not.toHaveBeenCalled();
  update({
    source: { ...source, timeline: source.timeline.slice(1), syncVersion: 2 },
  });
  expect(screen.getByText('0:00:02')).toBeTruthy();
  fireEvent.click(screen.getByText('場面を再生'));
  expect(sendTimelineWindowCommand).toHaveBeenCalledExactlyOnceWith({
    type: 'report-evidence',
    documentId: 'match',
    source: 'First',
    action: 'play',
    ids: ['2'],
  });
  apply();
  const next = onApply.mock.calls[0][0] as CodeWindowLayout;
  expect(next).toEqual({
    ...layout,
    buttons: [
      { ...layout.buttons[0], scriptSource: official },
      layout.buttons[1],
    ],
  });
  expect(layout.buttons[0].scriptSource).toBe(initial.source);
  const projected = resolveRecordingLayout(next);
  expect(projected.unavailable.has('time')).toBe(true);
  expect(projected.layout?.buttons[0].hotkey).toBeUndefined();
});
it('invalidates stale evidence on edits, rejects partial programs, and never applies on cancel', () => {
  const { onApply, onClose } = mount();
  fill(official);
  run();
  for (const text of [
    official + '\nUNKNOWN',
    'RENAME "new"',
    'SHOW LENGTH INSTANCES WHERE ROW = #"missing"',
  ]) {
    fill(text);
    expect(screen.queryByText('場面を再生')).toBeNull();
    run();
    expect(screen.getByText(/実行できません/)).toBeTruthy();
    apply();
  }
  fill(official.replace('Building', 'Missing'));
  run();
  expect(screen.getByText(/行「Missing」がありません/)).toBeTruthy();
  fireEvent.click(screen.getByText('場面を再生'));
  fireEvent.click(screen.getByText('キャンセル'));
  expect(onClose).toHaveBeenCalledOnce();
  expect(onApply).not.toHaveBeenCalled();
  expect(sendTimelineWindowCommand).not.toHaveBeenCalled();
});
it.each(['match', 'timeline', 'script', 'reference'] as const)(
  'revokes evidence and apply when %s changes',
  (reason) => {
    const { onApply, update } = mount();
    fill('SHOW LENGTH INSTANCES WHERE ROW = #"row"');
    run();
    expect(screen.getByText('4 秒')).toBeTruthy();
    if (reason === 'match')
      update({ source: { ...source, documentId: 'other' } });
    if (reason === 'timeline')
      update({ source: { ...source, frontTimelineName: 'other' } });
    if (reason === 'script')
      update({
        layout: {
          ...layout,
          buttons: [
            { ...layout.buttons[0], scriptSource: official },
            layout.buttons[1],
          ],
        },
      });
    if (reason === 'reference')
      update({ layout: { ...layout, buttons: [layout.buttons[0]] } });
    expect(screen.queryByText('場面を再生')).toBeNull();
    apply();
    expect(onApply).not.toHaveBeenCalled();
  },
);

const chartText = [
  '$first = INSTANCES WHERE ROW = #"row" AND START TIME >= 6',
  '$second = INSTANCES WHERE ROW = "Old"',
  'CHART(COUNT $first,"Later",COLOR(90,50,40),$first)',
  'CHART(COUNT $second,"Other",COLOR(10,20,80),$second)',
].join('\n');
it('previews, changes only the saved view, and resets it when replacing a chart with a scalar', () => {
  const existing = {
    ...layout,
    buttons: [
      { ...layout.buttons[0], scriptSource: chartText },
      layout.buttons[1],
    ],
  };
  const onApply = vi.fn();
  const { rerender } = render(
    <ReportFormulaEditor
      initial={{ ...initial, source: chartText }}
      layout={existing}
      source={source}
      onApply={onApply}
      onClose={vi.fn()}
    />,
  );
  run();
  apply();
  expect(onApply).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole('combobox', { name: 'グラフ形式' }), {
    target: { value: 'pie' },
  });
  fireEvent.change(screen.getByRole('combobox', { name: '表示内容' }), {
    target: { value: 'both' },
  });
  expect(screen.getAllByText('1件 · 50%')).toHaveLength(2);
  expect(
    screen.getByRole('img', { name: '円グラフ' }).querySelectorAll('path'),
  ).toHaveLength(2);
  apply();
  const next = onApply.mock.calls[0][0] as CodeWindowLayout;
  const view = { style: 'pie', labels: 'both' } as const;
  expect(next.buttons[0]).toEqual({
    ...existing.buttons[0],
    reportChartView: view,
  });
  expect(existing.buttons[0]).not.toHaveProperty('reportChartView');
  const payload = JSON.parse(JSON.stringify(createCodeWindowFilePayload(next)));
  expect(isCodeWindowFilePayload(payload)).toBe(true);
  const normalized = normalizeCodingPanel({
    codeWindows: [next],
  }).codeWindows?.find((w) => w.id === next.id);
  expect(normalized?.buttons[0].reportChartView).toEqual(view);
  payload.layout.buttons[0].reportChartView.style = 1;
  expect(isCodeWindowFilePayload(payload)).toBe(false);
  rerender(
    <ReportFormulaEditor
      key="again"
      initial={{ ...initial, source: chartText, view }}
      layout={next}
      source={source}
      onApply={onApply}
      onClose={vi.fn()}
    />,
  );
  fill(official);
  run();
  apply();
  expect(onApply.mock.calls[1][0].buttons[0]).not.toHaveProperty(
    'reportChartView',
  );
});
it.each([
  'bar',
  'column',
  'stackedBar',
  'stackedColumn',
  'pie',
  'donut',
] as const)(
  'selects the same saved interval on %s and correctly updates zero or empty inputs',
  (style) => {
    const data = {
      ...layout,
      buttons: [
        {
          ...layout.buttons[0],
          scriptSource: chartText,
          reportChartView: { style, labels: 'share' as const },
        },
        layout.buttons[1],
      ],
    };
    const model = resolveRecordingLayout(data);
    const card = (timeline: typeof source.timeline) => {
      const [result] = collectReportMetrics(model, timeline);
      return (
        <ReportMetricCard source={{ ...source, timeline }} result={result} />
      );
    };
    const { rerender } = render(card(source.timeline));
    fireEvent.click(screen.getByRole('button', { name: 'Later の場面を再生' }));
    expect(sendTimelineWindowCommand).toHaveBeenCalledExactlyOnceWith({
      type: 'report-evidence',
      documentId: 'match',
      source: 'First',
      ids: ['2'],
      action: 'play',
    });
    rerender(card(source.timeline.slice(0, 2)));
    expect(screen.getByText('100%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Later の場面を再生' }));
    expect(sendTimelineWindowCommand).toHaveBeenCalledTimes(1);
    if (style !== 'bar') {
      const shape = screen.getByRole('img').querySelector('path,rect')!;
      expect(shape.getAttribute('d') ?? '').not.toContain('NaN');
      fireEvent.click(shape);
      expect(sendTimelineWindowCommand).toHaveBeenLastCalledWith(
        expect.objectContaining({ ids: ['1'] }),
      );
    }
    rerender(card([]));
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('合計0件のため割合なし')).toBeTruthy();
  },
);
