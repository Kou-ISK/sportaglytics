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
import { collectMovieSlices, collectReportSlices } from './domain/reportSlices';
import { createCodeWindowFilePayload, isCodeWindowFilePayload } from './gateways/codeWindowRuntimeFileGateway';

afterEach(cleanup);
const clip = (id: string, actionName: string, startTime: number, endTime: number) =>
  ({ id, actionName, startTime, endTime, labels: [], memo: '' });
const clips = [clip('later','B',12,15), clip('a','A',0,10), clip('b','A',2,6),
  clip('second','B',7,11), clip('first','B',3,4)];

it('uses the exact selected originals from Report for a verified movie and no other surface', () => {
  const dir = mkdtempSync(join(tmpdir(), 'movie-'));
  try {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
      '-B', 'scripts/tests/synthetic-links.py', dir,
    ]);
    const bytes = readFileSync(join(dir, 'ranges'));
    const {layout} = makeNativeDraft(bytes, 'Synthetic');
    const wire: unknown = JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
    if (!isCodeWindowFilePayload(wire)) throw Error('expected working copy');
    for (const doc of [layout, wire.layout]) {
      const id = (key: string) => doc.buttons.find(b => b.scriptIdentifier === key)!.id;
      const view = resolveRecordingLayout(doc);
      const report = collectReportSlices(view,clips);
      const movies = collectMovieSlices(view,clips);
      const ids = ['overlap','unique','bounded'].map(id);
      expect(movies.map(m => m.filter.buttonId)).toEqual(ids);
      expect(movies.map(m => m.items.map(c => c.id))).toEqual([['first','second'],['later'],['second']]);
      expect(movies[0].items[1]).toBe(clips[3]);
      for (const m of movies) {
        expect(report.find(r => r.filter.buttonId === m.filter.buttonId)).toEqual(m);
        expect(view.unavailable.has(m.filter.buttonId)).toBe(true);
        expect(view.nativeIssues.get(m.filter.buttonId)).toContain('クリックで SHOW');
      }
      const press = vi.fn();
      const draw = (labelMode: boolean) => (
        <CustomCodeLayout layout={doc} teamContext={{team1Name:'',team2Name:''}}
          activeButtonIds={[]} activeLabelButtons={{}} isRecording={false}
          selectedTimelineLabels={[]} labelMode={labelMode}
          layoutContainerRef={React.createRef<HTMLDivElement>()} onButtonClick={press} />
      );
      const {container,rerender,unmount} = render(draw(false));
      const click = (key: string) => fireEvent.click(container.querySelector<HTMLElement>(
        '[data-code-window-button="'+key+'"]',
      )!);
      for (const key of [...ids,id('countOnly'),id('slot')]) click(key);
      expect(press.mock.calls.map(call => call[0].id)).toEqual(ids);
      rerender(draw(true));
      ids.forEach(click);
      expect(press).toHaveBeenCalledTimes(3);
      unmount();
      for (const bad of [clips[0], clip('same', 'B', 7, 10)]) {
        const result=collectMovieSlices(view,[...clips,bad],id('bounded'));
        expect(result[0].issue).toBeTruthy();
        expect(result[0].items).toEqual([]);
      }
    }
    expect(readFileSync(join(dir,'ranges'))).toEqual(bytes);
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
});

it('does not turn a scalar or a mismatched pair into an authored Make Movie', () => {
  const source = '$v=instances where row="B" limit 1,1\nshow count $v';
  const read = (scriptSource: string) => resolveRecordingLayout({
    id: 'doc', name: 'Test', canvasWidth: 200, canvasHeight: 200,
    buttons: [{id:'view',name:'Play',type:'movie',x:0,y:0,width:40,height:30,scriptSource}],
  });
  const valid = read(source+'\nshow $v');
  expect(collectMovieSlices(valid,clips)[0].items).toEqual([clips[3]]);
  for (const suffix of ['', '\nshow $other','\nshow $v\nEXIT'])
    expect(collectMovieSlices(read(source+suffix),clips)).toEqual([]);
  const broken = [...clips];
  broken[3] = clip('invalid','B',7,6);
  expect(collectMovieSlices(valid,broken)[0].issue).toBeTruthy();
});
