// @vitest-environment jsdom
import React from 'react';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { makeNativeDraft } from '../../../../../electron/src/sportscodeWindow/nativeDraft';
import { CustomCodeLayout } from './CustomCodeLayout';
import { resolveRecordingLayout } from './domain/nativeRecordingEdges';
import { scalarPreviews, collectReportMetrics } from './domain/reportMetrics';

import { collectReportSlices } from './domain/reportSlices';
import { isCodeWindowFilePayload } from './gateways/codeWindowRuntimeFileGateway';
afterEach(cleanup);

it('opens period and match duration shares as readouts and charts, including after saving', () => {
  const dir = mkdtempSync(join(tmpdir(), 'share-output-'));
  try {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
      '-B',
      'scripts/tests/synthetic-links.py',
      dir,
    ]);
    const raw = readFileSync(join(dir, 'shares'));
    const source = makeNativeDraft(raw, 'Example');
    const saved = JSON.stringify(source);
    const reopened: unknown = JSON.parse(saved);
    if (!isCodeWindowFilePayload(reopened)) throw Error('Invalid working copy');
    const rows = [
      ['A', 'Early', 0, 6],
      ['B', 'Early', 6, 8],
      ['A', 'Late', 9, 10],
      ['B', 'Late', 10, 13],
    ] as const;
    const items = rows.map(([actionName, name, startTime, endTime], i) => ({
      id: String(i),
      actionName,
      startTime,
      endTime,
      memo: '',
      labels: [{ name }, { name, group: 'Duplicate' }],
    }));
    const press = vi.fn();
    for (const { layout } of [source, reopened]) {
      const projection = resolveRecordingLayout(layout);
      const draw = (data: typeof items) => (
        <CustomCodeLayout
          layout={layout}
          instanceCounts={scalarPreviews(projection, data)}
          teamContext={{ team1Name: '', team2Name: '' }}
          activeButtonIds={[]}
          activeLabelButtons={{}}
          isRecording={false}
          selectedTimelineLabels={[]}
          layoutContainerRef={React.createRef<HTMLDivElement>()}
          onButtonClick={press}
        />
      );
      const { container, rerender, unmount } = render(draw(items));
      const metrics = collectReportMetrics(projection, items);
      const id = (key: string) =>
        layout.buttons.find((b) => b.scriptIdentifier === key)!.id;
      const notice = (names: string[]) =>
        collectReportSlices(projection, [], { names, total: 0, rows: [] }).find(
          (x) => x.filter.buttonId === id('missing'),
        );
      expect(notice(['Primary'])?.display).toBe('Check list');
      expect(notice(['Primary', 'Backup'])).toBeUndefined();
      expect(notice([])?.issue).toBeTruthy();
      expect(projection.unavailable.has(id('missing'))).toBe(true);
      for (const [key, percent, seconds] of [
        ['start', 75, [6, 2]],
        ['finish', 25, [1, 3]],
        ['whole', 58.3, [7, 5]],
      ] as const) {
        const scalar = metrics.find((m) => m.buttonId === id(key));
        const graph = metrics.find((m) => m.buttonId === id(key + 'Graph'));
        expect(scalar?.display).toBe(percent + ' %');
        expect(graph?.points?.[0].value).toBe(percent);
        expect(graph?.linkedSeries).toEqual([false, false]);
        for (const metric of [scalar, graph]) {
          expect(metric?.inputs.map((i) => i.seconds)).toEqual(seconds);
          expect(projection.unavailable.has(metric!.buttonId)).toBe(true);
        }
        const el = container.querySelector(
          '[data-code-window-button="' + id(key) + '"]',
        )!;
        expect(el.querySelector('output')?.textContent).toBe(percent + ' %');
        fireEvent.click(el);
      }
      expect(press).not.toHaveBeenCalled();
      rerender(draw([]));
      expect(
        container.querySelector(
          '[data-code-window-button="' + id('whole') + '"] output',
        )?.textContent,
      ).toBe('分母なし');
      unmount();
    }
    expect(JSON.stringify(source)).toBe(saved);
    expect(readFileSync(join(dir, 'shares'))).toEqual(raw);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
