// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import { ReportMetricCard } from './ReportMetricCard';
import { InstanceCountReport } from './InstanceCountReport';
import { sendTimelineWindowCommand } from './gateways/timelineWindowGateway';

vi.mock('./gateways/timelineWindowGateway', () => ({
  sendTimelineWindowCommand: vi.fn(),
}));
afterEach(cleanup);
const source: TimelineWindowSyncPayload = {
  documentId: 'match-1',
  frontTimelineName: 'First',
  syncVersion: 1,
  selectionRequestId: null,
  timeline: ['A', 'a', 'A'].map((actionName, i) => ({
    id: String(i),
    actionName,
    startTime: i,
    endTime: i + 1,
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
it('keeps Report actions bound to the counted instances and current document, even for reused IDs', () => {
  const result = { buttonId: 'b', name: 'Count', row: 'A', count: 2 };
  const { rerender } = render(
    <InstanceCountReport result={result} source={source} />,
  );
  expect(sendTimelineWindowCommand).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('場面を再生'));
  expect(sendTimelineWindowCommand).toHaveBeenCalledWith({
    type: 'report-evidence',
    action: 'play',
    ids: ['0', '2'],
    documentId: 'match-1',
    source: 'First',
  });
  rerender(
    <InstanceCountReport
      result={{ ...result, count: 1 }}
      source={{
        ...source,
        documentId: 'match-2',
        frontTimelineName: 'Second',
        timeline: source.timeline.slice(2),
      }}
    />,
  );
  fireEvent.click(screen.getByText('プレイリストに追加'));
  expect(sendTimelineWindowCommand).toHaveBeenLastCalledWith({
    type: 'report-evidence',
    action: 'playlist',
    ids: ['2'],
    documentId: 'match-2',
    source: 'Second',
  });
  rerender(
    <InstanceCountReport
      result={{ ...result, count: 0 }}
      source={{ ...source, timeline: [] }}
    />,
  );
  fireEvent.click(screen.getByText('場面を再生'));
  fireEvent.click(screen.getByText('プレイリストに追加'));
  expect(sendTimelineWindowCommand).toHaveBeenCalledTimes(2);
});

it('routes the two operands separately and never issues a command on refresh', () => {
  vi.clearAllMocks();
  const term = { buttonId: 'p', name: 'Share' };
  const result = {
    ...term,
    value: 67,
    display: '67%',
    inputs: [
      { ...term, row: 'A', count: 2, seconds: 2 },
      { ...term, row: 'a', count: 1, seconds: 1 },
    ],
  };
  const { rerender } = render(
    <ReportMetricCard source={source} result={result} />,
  );
  fireEvent.click(screen.getByText('計算に使った場面'));
  expect(sendTimelineWindowCommand).not.toHaveBeenCalled();
  fireEvent.click(screen.getAllByText('場面を再生')[0]);
  expect(sendTimelineWindowCommand).toHaveBeenLastCalledWith({
    type: 'report-evidence',
    documentId: 'match-1',
    source: 'First',
    action: 'play',
    ids: ['0', '2'],
  });
  rerender(
    <ReportMetricCard
      source={{ ...source, documentId: 'other' }}
      result={result}
    />,
  );
  expect(sendTimelineWindowCommand).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getAllByText('プレイリストに追加')[1]);
  expect(sendTimelineWindowCommand).toHaveBeenLastCalledWith({
    type: 'report-evidence',
    documentId: 'other',
    source: 'First',
    action: 'playlist',
    ids: ['1'],
  });
});

it('inspects individual source scenes without navigating to a replacement or sending edits', () => {
  vi.clearAllMocks();
  const result = { buttonId: 'a', name: 'Some', row: 'A', count: 2 };
  const current = { ...source, reportCanLocate: true };
  const { rerender } = render(
    <InstanceCountReport result={result} source={current} />,
  );
  fireEvent.click(screen.getByText('元の場面を確認'));
  fireEvent.click(screen.getByText('次へ'));
  expect(sendTimelineWindowCommand).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('タイムラインで選択'));
  expect(sendTimelineWindowCommand).toHaveBeenCalledWith({
    type: 'report-evidence',
    action: 'locate',
    documentId: 'match-1',
    ids: ['2'],
    source: 'First',
    syncVersion: 1,
  });
  rerender(<InstanceCountReport result={result} source={source} />);
  fireEvent.click(screen.getByText('タイムラインで選択'));
  rerender(
    <InstanceCountReport
      result={result}
      source={{
        ...current,
        timeline: source.timeline.map((scene) =>
          scene.id === '2' ? { ...scene, id: 'other' } : scene,
        ),
      }}
    />,
  );
  expect(screen.queryByText('タイムラインで選択')).toBeNull();
  expect(sendTimelineWindowCommand).toHaveBeenCalledTimes(1);
});

it('separates the whole row from matching clips for a label percentage', () => {
  vi.clearAllMocks();
  const timeline = source.timeline.map((item, i) => ({
    ...item,
    labels: i === 2 ? [] : [{ name: 'Made' }, { name: 'Made' }],
  }));
  const result = {
    buttonId: 'b',
    name: 'Rate',
    row: 'A',
    count: 1,
    occurrences: 2,
    labelRateBase: 2,
    tally: { kind: 'occurrences' as const, name: 'Made' },
  };
  render(
    <InstanceCountReport result={result} source={{ ...source, timeline }} />,
  );
  expect(screen.getByText('100%')).toBeTruthy();
  fireEvent.click(screen.getByText('分母 · この行の全2場面'));
  const all = within(screen.getByRole('group', { name: '分母の根拠' }));
  const hits = within(screen.getByRole('group', { name: '分子の根拠' }));
  expect(hits.getByText('行「A」 · 1件')).toBeTruthy();
  expect(all.getByText('行「A」 · 2件')).toBeTruthy();
  fireEvent.click(all.getByText('場面を再生'));
  expect(sendTimelineWindowCommand).toHaveBeenLastCalledWith({
    type: 'report-evidence',
    action: 'play',
    ids: ['0', '2'],
    documentId: 'match-1',
    source: 'First',
  });
  fireEvent.click(hits.getByText('プレイリストに追加'));
  expect(sendTimelineWindowCommand).toHaveBeenLastCalledWith({
    type: 'report-evidence',
    action: 'playlist',
    ids: ['0'],
    documentId: 'match-1',
    source: 'First',
  });
});

it('retains the group and all exclusions in both OUTPUT COLOR playback actions', () => {
  vi.mocked(sendTimelineWindowCommand).mockClear();
  const timeline = ['Miss', 'Miss', 'Miss', 'Miss', 'Made', 'Miss'].map((name, i) => ({
    ...source.timeline[0], id: 'id-' + i, startTime: i, endTime: i + 1,
    actionName: i === 0 ? 'Excluded' : 'Other',
    labels: [{ name }, { name: i === 1 ? 'Void' : i === 2 ? 'Offside' : 'Ok',
      group: i === 3 ? 'Other' : 'Play' }],
  }));
  render(<InstanceCountReport source={{ ...source, timeline }} result={{
    buttonId: 'test', name: 'Comparison', count: 1, row: 'Excluded', exclude: true,
    labels: { left: 'Made', operator: 'and not', right: 'Void', more: ['Offside'] },
    group: { name: 'Play', absent: false }, comparison: { name: 'Miss', count: 1 },
    outputColor: '#ff0000',
  }} />);
  fireEvent.click(screen.getByText(/比較したラベル/));
  const play = screen.getAllByRole('button', { name: '場面を再生' });
  fireEvent.click(play[0]);
  fireEvent.click(play[1]);
  expect(vi.mocked(sendTimelineWindowCommand).mock.calls.map(([command]) => command))
    .toEqual([
      expect.objectContaining({ type: 'report-evidence', action: 'play', ids: ['id-5'] }),
      expect.objectContaining({ type: 'report-evidence', action: 'play', ids: ['id-4'] }),
    ]);
});

it('distinguishes the number of repeats from the number of qualifying scenes', () => {
  const result = {
    buttonId: 'totals',
    name: 'Summary',
    count: 2,
    row: 'A',
    reportOnly: true,
    displayOnly: true as const,
    labels: { left: 'Mark', frequency: { comparison: '=' as const, times: 5 } },
  };
  render(<InstanceCountReport result={result} source={source} />);
  expect(screen.getByText('ラベル「Mark」がちょうど5回の区間')).toBeTruthy();
  expect(screen.getByText('行「A」 · 2件')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

it('reports repeat labels and occupied scenes separately without offering evidence actions', () => {
  const result = {
    buttonId: 'mark', name: 'Summary', count: 1,
    displayOnly: true as const, reportOnly: true, occurrences: 3,
    tally: { kind: 'occurrences' as const, name: 'Touch', limit: { offset: 1, take: 1 } },
  };
  render(<InstanceCountReport result={result} source={source} />);
  expect(screen.getByText('すべての行 · ラベル「Touch」 · 延べ3件')).toBeTruthy();
  expect(screen.getByText('該当する区間は1件')).toBeTruthy();
  expect(screen.getByText('開始順で1区間を除いた先頭1区間が対象')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

it('distinguishes period values from group presence on read-only surfaces', () => {
  const show = (value?: string) => (
    <InstanceCountReport source={source} result={{
      buttonId: 'phase', name: 'Entry', count: 1, row: 'Zone',
      reportOnly: true, displayOnly: true,
      group: { name: 'Period', absent: false, value }, labels: { left: 'Attack' },
    }} />
  );
  const { rerender } = render(show('First'));
  expect(screen.getByText('グループ「Period」のラベル「First」がある区間')).toBeTruthy();
  rerender(show('Second'));
  expect(screen.getByText('グループ「Period」のラベル「Second」がある区間')).toBeTruthy();
  expect(screen.queryByText(/First/)).toBeNull();
  expect(screen.getByText('ラベル「Attack」')).toBeTruthy();
  rerender(show());
  expect(screen.getByText('グループ「Period」がある区間')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});
