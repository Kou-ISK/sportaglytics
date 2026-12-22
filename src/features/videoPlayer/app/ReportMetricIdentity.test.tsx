// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { makeNativeDraft } from '../../../../electron/src/sportscodeWindow/nativeDraft';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import { sendTimelineWindowCommand } from './gateways/timelineWindowGateway';
import { ReportFormulaEditor } from './ReportFormulaEditor';
import { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';
import { collectReportMetrics } from '../components/Controls/domain/reportMetrics';

vi.mock('./gateways/timelineWindowGateway', () => ({
  sendTimelineWindowCommand: vi.fn(),
}));
afterEach(cleanup);
it('previews only the selected chart and movie even when a recording timer precedes it', () => {
  const { layout } = makeNativeDraft(
    Buffer.from(
      readFileSync('electron/src/sportscodeWindow/Stats.synthetic.b64', 'utf8'),
      'base64',
    ),
    'Stats',
  );
  const script =
    '$a = INSTANCES WHERE ROW = "East"\nCHART(COUNT $a,"East",COLOR(50,50,50),$a)';
  layout.buttons.push({
    id: 'plot',
    type: 'action',
    name: 'Chart',
    scriptSource: script,
    x: 10,
    y: 10,
    width: 60,
    height: 45,
  });
  const source: TimelineWindowSyncPayload = {
    documentId: 'game',
    frontTimelineName: 'A',
    syncVersion: 1,
    selectionRequestId: null,
    timeline: ['Pursuit', 'East'].map((actionName, i) => ({
      id: 'clip' + i,
      actionName,
      startTime: i * 7,
      endTime: i * 7 + 5,
      memo: '',
    })),
    rows: [],
    maxSec: 14,
    currentTime: 0,
    isPlaying: false,
    playbackRate: 1,
    selectedIds: [],
    teamNames: [],
    videoSources: [],
    hotkeys: [],
    updatedAt: 0,
  };
  const metrics = collectReportMetrics(
    resolveRecordingLayout(layout),
    source.timeline,
  );
  expect(metrics.find((m) => m.name === 'Pursuit')?.display).toBe('0:00:05');
  expect(metrics[0].buttonId).not.toBe('plot');
  expect(metrics.at(-1)?.buttonId).toBe('plot');
  render(
    <ReportFormulaEditor
      initial={{
        id: 'plot',
        source: script,
        documentId: 'game',
        timeline: 'A',
      }}
      layout={layout}
      source={source}
      onApply={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByText('試算する'));
  fireEvent.click(screen.getByRole('button', { name: '場面を再生' }));
  expect(sendTimelineWindowCommand).toHaveBeenCalledExactlyOnceWith({
    type: 'report-evidence',
    documentId: 'game',
    source: 'A',
    ids: ['clip1'],
    action: 'play',
  });
  expect(screen.getByText('1件')).toBeTruthy();
});
