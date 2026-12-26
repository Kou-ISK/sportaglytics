// @vitest-environment jsdom
import React from 'react';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { makeNativeDraft } from '../../../../../electron/src/sportscodeWindow/nativeDraft';
import { collectInstanceCounts, matchesCount } from './domain/instanceCounts';
import { CustomCodeLayout } from './CustomCodeLayout';
import { resolveRecordingLayout } from './domain/nativeRecordingEdges';
import { scalarPreviews, percentagePreviews } from './domain/reportMetrics';

afterEach(cleanup);

it('paints the actual native percentage cells, resets stale colors and grants no presses', () => {
  const dir = mkdtempSync(join(tmpdir(), 'display-test-'));
  try {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
      '-B', 'scripts/tests/synthetic-links.py', dir,
    ]);
    const { layout } = makeNativeDraft(readFileSync(join(dir, 'displays')), 'Test');
    const id = (key: string) => layout.buttons.find(b => b.scriptIdentifier === key)!.id;
    const first = layout.buttons.find(b => b.id === id('cell59'))!;
    first.nativeOrigin!.appearance = { fill: { r: 0, g: 1, b: 0, a: 1 } };
    const press = vi.fn();
    const projected = resolveRecordingLayout(layout);
    const draw = (times: number[]) => {
      const rows = times.map((endTime, i) => ({
        id: String(i), actionName: i ? 'Second' : 'First',
        startTime: 0, endTime, labels: [], memo: '',
      }));
      const previews = [...percentagePreviews(projected, rows), ...scalarPreviews(projected, rows)];
      for (const preview of previews)
        if (preview.outputColor) expect(preview.outputColor).toMatch(/^#[a-f0-9]{6}$/);
      return <CustomCodeLayout layout={layout} instanceCounts={previews}
        teamContext={{ team1Name: '', team2Name: '' }} activeButtonIds={[]}
        activeLabelButtons={{}} isRecording={false} selectedTimelineLabels={[]}
        layoutContainerRef={React.createRef<HTMLDivElement>()} onButtonClick={press} />;
    };
    const { container, rerender } = render(draw([6, 4]));
    const cell = (key: string) => container.querySelector<HTMLElement>(
      '[data-code-window-button="' + id(key) + '"]',
    )!;
    const color = (key: string) => getComputedStyle(cell(key)).backgroundColor;
    expect(cell('seconds').querySelector('output')?.textContent).toBe('6.00');
    fireEvent.click(cell('seconds'));
    expect(color('cell59')).toBe('rgb(255, 0, 0)');
    expect(color('cell61')).toBe('rgb(0, 0, 255)');
    fireEvent.click(cell('cell59'));
    expect(press).not.toHaveBeenCalled();
    rerender(draw([4, 6]));
    expect(cell('seconds').querySelector('output')?.textContent).toBe('4.00');
    expect(color('cell59')).toBe('rgb(0, 0, 255)');
    rerender(draw([]));
    expect(color('cell59')).toBe('rgb(0, 255, 0)');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('opens only the paired event selection from Code and keeps Label and opaque surfaces inert', () => {
  const dir = mkdtempSync(join(tmpdir(), 'archive-preview-'));
  try {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
      '-B', 'scripts/tests/synthetic-links.py', dir,
    ]);
    const { layout } = makeNativeDraft(readFileSync(join(dir, 'preview')), 'Test');
    const entry = layout.buttons.find(b => b.scriptIdentifier === 'paired')!;
    const grid = layout.buttons.find(b => b.scriptIdentifier === 'bounds')!;
    const teamContext = { team1Name: '', team2Name: '' };
    const create = (actionName: string, ...pairs: string[][]) => ({
      actionName, labels: pairs.map(([group, name]) => ({ group, name })),
    });
    const rows = [
      create('Score', ['Origin','Cross'], ['Period','Early'], ['Origin','Cross']),
      create('Score', ['Origin','Other'], ['Other','Cross'], ['Period','Early']),
      create('Score', ['Origin','Cross'], ['Period','Late']),
      create('Attempt', ['Origin','Cross'], ['Period','Early']),
    ];
    const press = vi.fn();
    const draw = (labelMode: boolean) => (
      <CustomCodeLayout layout={layout} teamContext={teamContext}
        activeButtonIds={[]} activeLabelButtons={{}} isRecording={false}
        selectedTimelineLabels={[]} labelMode={labelMode}
        layoutContainerRef={React.createRef<HTMLDivElement>()} onButtonClick={press} />
    );
    const { container, rerender } = render(draw(false));
    const click = (id: string) => fireEvent.click(container.querySelector<HTMLElement>(
      '[data-code-window-button="' + id + '"]',
    )!);
    click(grid.id);
    click(entry.id);
    expect(press).toHaveBeenCalledTimes(1);
    expect(press.mock.calls[0][0].id).toBe(entry.id);
    rerender(draw(true));
    click(entry.id);
    expect(press).toHaveBeenCalledTimes(1);
    for (const period of ['', ' and "Early"']) {
      const selector = '"Origin":"Cross"' + period + ' where row = "Score"';
      entry.scriptSource = '$n = count ' + selector + '\nshow $n\nshow ' + selector;
      const read = () => collectInstanceCounts(resolveRecordingLayout(layout), rows, teamContext, true)
        .find(r => r.buttonId === entry.id && r.archivePreview);
      const result = read()!;
      const expected = period ? [rows[0]] : [rows[0], rows[2]];
      expect(result.count).toBe(expected.length);
      expect(rows.filter(s => matchesCount(s, result))).toEqual(expected);
      entry.scriptSource = entry.scriptSource.replace('Cross', 'Other');
      expect(read()).toBeUndefined();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
