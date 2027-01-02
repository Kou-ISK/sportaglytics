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
    const shapes = ['stackedBar','column','donut'] as const;
    const ids = ['startGraph','finishGraph','wholeGraph'];
    ids.forEach((id,i)=>{
      reopened.layout.buttons.find(b=>b.scriptIdentifier===id)!.reportChartView={style:shapes[i],labels:'share'};
    });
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
        const chart = container.querySelector('[data-code-window-button="' + id(key+'Graph') + '"]')!;
        const legend = chart.querySelector('output span[title]');
        expect(legend?.getAttribute('title')).toBe(graph?.display);
        expect(legend?.textContent).toContain('One ' + percent + '%');
        expect(legend?.querySelector('span')?.style.color).toBe('rgb(255, 0, 0)');
        const plot = legend?.querySelector('svg');
        if (layout===source.layout) expect(plot).toBeNull();
        else {
          expect(plot?.getAttribute('aria-label')).toBe(
            ['積み上げ横棒','縦棒','ドーナツ'][ids.indexOf(key+'Graph')]+'グラフ');
          expect(plot?.querySelectorAll('rect,path')).toHaveLength(2);
          expect(plot?.firstElementChild?.getAttribute('fill')).toBe(graph?.points?.[0].fill);
        }
        fireEvent.click(chart);
        fireEvent.click(el);
      }
      expect(press).not.toHaveBeenCalled();
      rerender(draw([]));
      expect(container.querySelector('[data-code-window-button="' + id('wholeGraph') + '"] output')?.textContent).toBe('分母なし');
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

it('rounds on the saved action surface without rounding its evidence or enabling other action slots', async () => {
  const { durationMovie } = await import('./domain/reportMetrics');
  const { collectInstanceCounts } = await import('./domain/instanceCounts');
  const dir = mkdtempSync(join(tmpdir(), 'time-output-'));
  try {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
      '-B','scripts/tests/synthetic-links.py',dir,
    ]);
    const source = makeNativeDraft(readFileSync(join(dir,'ranges')), 'Example');
    const reopened:unknown = JSON.parse(JSON.stringify(source));
    if (!isCodeWindowFilePayload(reopened)) throw Error('Invalid working copy');
    const data = [
      { id:'one',startTime:2,endTime:12.008,actionName:'A',memo:'',labels:[] },
      { id:'two',startTime:18,endTime:69.125,actionName:'A',memo:'',labels:[] },
      { id:'excluded',startTime:0,endTime:7,actionName:'B',memo:'',labels:[] },
    ];
    for (const {layout} of [source,reopened]) {
      const view = resolveRecordingLayout(layout);
      const id = (key:string)=>layout.buttons.find(b=>b.scriptIdentifier===key)!.id;
      const context={team1Name:'',team2Name:''};
      const outputs=scalarPreviews(view,data);
      const read=(key:string)=>outputs.find(o=>o.buttonId===id(key))?.metricOutput;
      expect(read('caption')).toBe('2');
      expect(read('digits')).toBe('5');
      expect(collectReportMetrics(view,data).find(m=>m.buttonId===id('caption'))).toMatchObject({
        display:'2 場面',value:null,
      });
      expect(read('timer')).toBe('0:01:01');
      expect(read('rawTime')).toBe('61.133 秒');
      expect(read('rounded')).toBe('61.13 秒');
      expect(read('durationFilm')).toBe('61.13 秒');
      const counts=collectInstanceCounts(view,data,context,'canvas');
      expect(counts.find(r=>r.buttonId===id('rangeGate'))).toMatchObject({count:1,displayOnly:true});
      const movie=id('durationFilm');
      expect(view.unavailable.has(movie)).toBe(true);
      const report=collectReportMetrics(view,data).find(m=>m.buttonId===movie);
      expect(report?.inputs[0]).toMatchObject({row:'A',seconds:61.133,count:2});
      expect(durationMovie(view,data,movie)).toEqual(report?.inputs[0]);
      expect(durationMovie(view,[...data,{...data[2],id:'one'}],movie)).toBeUndefined();
      expect(durationMovie(view,[...data,{...data[0],id:'bad',endTime:1}],movie)).toBeUndefined();
      const press=vi.fn();
      const draw=(labelMode:boolean)=>(
        <CustomCodeLayout layout={layout} recordingProjection={view} instanceCounts={outputs}
          teamContext={context} activeButtonIds={[]} activeLabelButtons={{}}
          labelMode={labelMode} isRecording={false} selectedTimelineLabels={[]}
          layoutContainerRef={React.createRef<HTMLDivElement>()} onButtonClick={press}/>
      );
      const {container,rerender,unmount}=render(draw(false));
      const surface=(key:string)=>container.querySelector<HTMLElement>('[data-code-window-button="'+id(key)+'"]')!;
      expect(surface('durationFilm').textContent).toContain('61.13');
      expect(surface('caption').textContent).toContain('2 場面');
      expect(surface('digits').textContent).toContain('52');
      for (const key of ['caption','digits','timer','rawTime','rounded','toggleDuration','swapped','endFilm','rangeGate']) {
        expect(durationMovie(view,data,id(key))).toBeUndefined();
        fireEvent.click(surface(key));
      }
      expect(press).not.toHaveBeenCalled();
      fireEvent.click(surface('durationFilm'));
      expect(press.mock.calls[0][0].id).toBe(movie);
      rerender(draw(true));
      expect(surface('caption').textContent).toContain('2 場面');
      expect(surface('digits').textContent).toContain('52');
      fireEvent.click(surface('caption'));
      fireEvent.click(surface('durationFilm'));
      expect(press).toHaveBeenCalledTimes(1);
      unmount();
    }
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
});
