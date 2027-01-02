// @vitest-environment jsdom
import React from 'react';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TimelineData } from '../../../../types/timeline/core';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { makeNativeDraft } from '../../../../../electron/src/sportscodeWindow/nativeDraft';
import { CustomCodeLayout } from './CustomCodeLayout';
import { resolveRecordingLayout } from './domain/nativeRecordingEdges';
import { collectInstanceCounts } from './domain/instanceCounts';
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
      const scoped = ['nthView','exceptView','aliasMovie'].map(id);
      const rows = [{name:'A'}, {name:'Empty'}, {name:'B'}];
      for (const key of scoped) {
        const read = (data:TimelineData[], list=rows)=>collectMovieSlices(view,data,key,list)[0];
        expect(read(clips)).toMatchObject({display:'1件',items:[clips[3]]});
        expect(read(clips).items[0]).toBe(clips[3]);
        expect(read(clips)).toEqual(collectReportSlices(view,clips,undefined,rows).find(r=>r.filter.buttonId===key));
        expect(read(clips,[]).issue).toBeTruthy();
        expect(read([...clips,clip('tie','B',7,11)]).issue).toBeTruthy();
        expect(read([...clips,clip('bad','B',2,NaN)]).issue).toBeTruthy();
        expect(view.unavailable.has(key)).toBe(true);
      }
      const movies = collectMovieSlices(view,clips).filter(row=>!scoped.includes(row.filter.buttonId));
      const ids = ['overlap','unique','bounded','previous','lastPair','after'].map(id);
      expect(movies.map(m => m.filter.buttonId)).toEqual(ids);
      expect(movies.map(m => m.items.map(c => c.id))).toEqual([['first','second'],['later'],['second'],['second'],['second','later'],[]]);
      expect(movies[0].items[1]).toBe(clips[3]);
      expect(movies[3].items[0]).toBe(clips[3]);
      const labelled=clips.map(c=>({...c,labels:c.id==='second'?[{name:'One'},{name:'Two'}]:[{name:'Other'}]}));
      const counts=collectInstanceCounts(view,labelled,{team1Name:'',team2Name:''},'canvas');
      expect(counts.find(c=>c.buttonId===id('tailLabels'))).toMatchObject({count:1,occurrences:2});
      expect(collectMovieSlices(view,[clips[0]],id('previous'))[0].issue).toBeTruthy();
      expect(collectMovieSlices(view,[...clips,clip('tie','B',7,10)],id('previous'))[0].issue).toBeTruthy();
      for (const m of movies) {
        expect(report.find(r => r.filter.buttonId === m.filter.buttonId)).toEqual(m);
        expect(view.unavailable.has(m.filter.buttonId)).toBe(true);
        expect(view.nativeIssues.get(m.filter.buttonId)).toContain('クリックで SHOW');
      }
      expect(movies.at(-1)?.issue).toContain('基準');
      const tagged = (name:string,row:string,start:number,end:number,...tags:string[]):TimelineData =>
        ({...clip(name,row,start,end), labels:tags.map(name=>({name}))});
      const valid=tagged('x','A',0.11,0.16,'Go','Hold');
      const last=tagged('cut','Gate',0.08,0.10,'Switch');
      const scene=tagged('y','B',0.22,0.29,'Hold');
      const sample=[
        scene, tagged('firstCut','Gate',0,0.01,'Switch'),valid,last,
        tagged('old','A',0.04,0.05,'Go'), tagged('wrong','Gate',0.23,0.24,'No'),
        tagged('excluded','Review',0.14,0.25,'Go'), tagged('l','A',0.10,0.22,'Go'),
        tagged('r','A',0.19,0.30,'Go'), tagged('later','A',0.31,0.32,'Hold'),
      ];
      const after=(data:TimelineData[])=>collectMovieSlices(view,data,id('after'))[0];
      expect(after(sample)).toMatchObject({display:'2件',filter:{count:2,exclude:true}});
      expect(after(sample).items).toEqual([valid,scene]);
      expect(after(sample).items[1]).toBe(scene);
      // 1e-7 + 0.2 would put the exact right endpoint inside the interval.
      expect(after([tagged('micro','Gate',0,1e-7,'Switch'),
        tagged('edge','B',0.1,0.2000001,'Go'),valid]).items).toEqual([valid]);
      expect(collectReportSlices(view,sample).find(r=>r.filter.buttonId===id('after'))).toEqual(after(sample));
      expect(after([...sample,tagged('new','Gate',0.4,0.5,'Switch')])).toMatchObject({display:'0件',items:[]});
      for(const bad of [last,tagged('tie','Gate',0.08,0.11,'Switch'),tagged('bad','B',0.12,NaN,'Hold')]){
        expect(after([...sample,bad]).issue).toBeTruthy();
        expect(after([...sample,bad]).items).toHaveLength(0);
      }
      expect(collectMovieSlices(view,sample,id('afterSwitch'))).toEqual([]);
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
      for (const key of [...ids,id('countOnly'),id('slot'),id('tailLabels'),id('afterSwitch')]) click(key);
      expect(press.mock.calls.map(call => call[0].id)).toEqual(ids);
      rerender(draw(true));
      ids.forEach(click);
      expect(press).toHaveBeenCalledTimes(ids.length);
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

it('limits the matching pairs in time order before playing their original segments', () => {
  const expr = '"Period":"Second" AND "Phase":"Attack" WHERE ROW = "B"';
  const read = (query: string) => resolveRecordingLayout({
    id: 'doc', name: 'Window', canvasWidth: 200, canvasHeight: 200,
    buttons: [{id:'view',name:'Clips',type:'movie',x:0,y:0,width:40,height:30,
      scriptSource:'$set = ' + query + '\nSHOW COUNT $set\nSHOW $set'}],
  });
  const period = {group:'Period',name:'Second'};
  const phase = {group:'Phase',name:'Attack'};
  const input = clips.map(item => ({ ...item, labels: [
    period, item.id === 'first' ? {...phase, group:'Other'} : phase,
  ] }));
  const view = read(expr + ' LIMIT 1,1');
  const [movie] = collectMovieSlices(view, input);
  expect(movie).toEqual(collectReportSlices(view, input)[0]);
  expect(movie.items).toHaveLength(1);
  expect(movie.items[0]).toBe(input[0]);
  expect(movie.items[0]).toMatchObject({ id:'later', startTime:12, endTime:15 });
  expect(collectMovieSlices(read(expr+' LIMIT -1,-1'), input)).toEqual([]);
  input[3].labels.push(phase);
  expect(collectMovieSlices(view, input)[0]).toMatchObject({
    issue: expect.stringContaining('重複'), items: [],
  });
});

it('plays a two-group selection on an observed movie surface only, including after save', async () => {
  const { collectInstanceCounts, matchesCount, liveButtonCounts } = await import('./domain/instanceCounts');
  const dir = mkdtempSync(join(tmpdir(), 'event-movie-'));
  try {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
      '-B', 'scripts/tests/synthetic-links.py', dir,
    ]);
    const {layout} = makeNativeDraft(readFileSync(join(dir, 'preview')), 'Synthetic');
    const movie = layout.buttons.find(b => b.scriptIdentifier === 'paired')!;
    const expr = '"Period":"Second" AND "Phase":"Attack" WHERE ROW = "B"';
    movie.scriptSource = '$set = ' + expr + '\nSHOW COUNT $set\nSHOW $set';
    const wire: unknown = JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
    if (!isCodeWindowFilePayload(wire)) throw Error('save');
    for (const doc of [layout, wire.layout]) {
      const model = resolveRecordingLayout(doc);
      const period = {group:'Period', name:'Second'};
      const phase = {group:'Phase', name:'Attack'};
      const input = clips.map(item => ({ ...item, labels: [
        period, item.id === 'later' ? phase : {...phase, group:'Marker'},
      ] }));
      const read = () => collectInstanceCounts(model,input,{team1Name:'',team2Name:''},'canvas')
        .filter(r => r.archivePreview);
      const results = read();
      expect(results).toMatchObject([{buttonId:movie.id, count:1}]);
      expect(input.filter(row => matchesCount(row,results[0]))).toEqual([input[0]]);
      expect(liveButtonCounts(results)).toEqual([]);
      expect(model.recordingRoutes?.has(movie.id) ?? false).toBe(false);
      input[0].labels.push(period);
      expect(read()[0].issue).toContain('重複');
    }
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
});

it('uses resolved colors on the witnessed period switch only, without granting a shortcut', () => {
  const dir = mkdtempSync(join(tmpdir(), 'switch-colors-'));
  try {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
      '-B', 'scripts/tests/synthetic-links.py', dir,
    ]);
    const bytes = readFileSync(join(dir,'dualPalette'));
    const layout = makeNativeDraft(bytes,'Synthetic').layout;
    const wire: unknown = JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
    if (!isCodeWindowFilePayload(wire)) throw Error('save');
    for (const doc of [layout, wire.layout]) {
      const action = doc.buttons.find(b => b.scriptIdentifier === 'p1')!;
      const id = action.id;
      const press = vi.fn();
      expect(resolveRecordingLayout(doc).actions?.switches.has(id) ?? false).toBe(false);
      const draw = (held:boolean) => {
        const active = held ? [id] : [];
        const view = resolveRecordingLayout(doc, active, undefined, [], [], true);
        expect(view.passive?.programs.size).toBeGreaterThan(0);
        expect(view.actions?.switches.has(id)).toBe(true);
        expect(view.unavailable.has(id)).toBe(true);
        return <CustomCodeLayout layout={doc} recordingProjection={view}
          teamContext={{team1Name:'',team2Name:''}} activeButtonIds={active}
          activeLabelButtons={{}} isRecording={false} selectedTimelineLabels={[]}
          layoutContainerRef={React.createRef<HTMLDivElement>()} onButtonClick={press}/>;
      };
      const {container,rerender,unmount} = render(draw(false));
      const surface = () => container.querySelector<HTMLElement>('[data-code-window-button="'+id+'"]')!;
      const fill = () => getComputedStyle(surface()).backgroundColor;
      expect(fill()).toBe('rgb(0, 0, 255)');
      fireEvent.click(surface());
      expect(press).toHaveBeenCalledTimes(1);
      rerender(draw(true));
      expect(fill()).toBe('rgb(255, 0, 0)');
      rerender(draw(false));
      expect(fill()).toBe('rgb(0, 0, 255)');
      unmount();
      action.scriptSource = action.scriptSource!.replace('"dim"', '"missing"');
      const broken = resolveRecordingLayout(doc, [], undefined, [], [], true);
      expect(broken.actions?.switches.has(id) ?? false).toBe(false);
      expect(broken.unavailable.has(id)).toBe(true);
    }
    expect(readFileSync(join(dir,'dualPalette'))).toEqual(bytes);
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
});

it('filters both operands before overlap and exclusion on a raw movie and its saved copy', () => {
  const dir = mkdtempSync(join(tmpdir(), 'event-pairs-'));
  try {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
      '-B', 'scripts/tests/synthetic-links.py', dir,
    ]);
    const bytes = readFileSync(join(dir, 'twoSets'));
    const {layout} = makeNativeDraft(bytes, 'Synthetic');
    const wire: unknown = JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
    if (!isCodeWindowFilePayload(wire)) throw new Error('save');
    for (const doc of [layout, wire.layout]) {
      const view = resolveRecordingLayout(doc);
      const input = clips.map(item => ({ ...item, labels: item.actionName === 'A'
        ? [{group:'Period',name:'Second'}, {group:item.id === 'a' ? 'Other' : 'Phase',name:'Attack'}]
        : [{group:'Zone',name:'Wide, right'}, {group:'Result',name:item.id === 'later' ? 'Lost' : 'Won'}],
      }));
      const read = () => collectMovieSlices(view, input);
      const movies = read();
      expect(movies).toHaveLength(2);
      expect(movies.map(m => m.items.map(item => item.id))).toEqual([['first'], ['second']]);
      expect(movies[1].items[0]).toBe(input[3]);
      expect(movies[1].description).toContain('Phase / Attack');
      expect(collectReportSlices(view,input)).toEqual(movies);
      for (const i of [2, 4]) {
        input[i].labels.push(input[i].labels[0]);
        for (const m of read()) {
          expect(m.issue).toContain('重複');
          expect(m.items).toEqual([]);
          expect(m.filter.count).toBe(0);
        }
        input[i].labels.pop();
      }
      input.splice(2,1);
      expect(read().map(m => m.items.map(item => item.id))).toEqual([[], ['first','second']]);
    }
    expect(readFileSync(join(dir, 'twoSets'))).toEqual(bytes);
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
});

it('uses an independently witnessed period for its observer and movie filter, keeping chart evidence separate', async () => {
  const {matchesCount}=await import('./domain/instanceCounts');
  const {filterPreview}=await import('./domain/archiveActions');
  const {collectReportMetrics}=await import('./domain/reportMetrics');
  const dir=mkdtempSync(join(tmpdir(),'period-report-'));
  try {
    execFileSync(process.platform==='win32'?'python':'python3',['-B','scripts/tests/synthetic-links.py',dir]);
    const {layout}=makeNativeDraft(readFileSync(join(dir,'periodFilter')),'Synthetic');
    const wire: unknown=JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
    if (!isCodeWindowFilePayload(wire)) throw Error('save');
    const timeline = ['A','B','A'].map((row,i)=>({...clip(String(i),row,i,i+1),labels:[{name:i===2?'Late':'Early'}]}));
    for(const doc of [layout,wire.layout]){
      const button=(key:string)=>doc.buttons.find(b=>b.scriptIdentifier===key)!;
      const first=button('p1').id,second=button('p2').id,output=button('slice').id;
      const view=(ids:string[])=>resolveRecordingLayout(doc,ids,undefined,[],[],true);
      expect(resolveRecordingLayout(doc,[first]).actions?.movies.has(output)??false).toBe(false);
      expect(view([first]).passive?.toggles?.has(first)).toBe(true);
      const result=filterPreview(view([first]).actions,output,timeline);
      expect(result).toMatchObject({row:{count:1},movie:{count:2}});
      expect(timeline.filter(item=>matchesCount(item,result!.movie))).toEqual(timeline.slice(0,2));
      expect(filterPreview(view([second]).actions,output,timeline)?.movie.count).toBe(1);
      for(const ids of [[],[first,second]]) expect(view(ids).actions?.movies.has(output)).toBe(false);
      const report=()=>collectReportMetrics(view([first]),timeline).find(m=>m.buttonId===button('rawSeries').id);
      expect(report()).toMatchObject({linkedSeries:[true],points:[{name:'A, primary',value:2}]});
      expect(timeline.filter(item=>matchesCount(item,report()!.inputs[0]))).toEqual([timeline[0],timeline[2]]);
      button('rawSeries').scriptSource=button('rawSeries').scriptSource!.replace('A”','A"');
      expect(report()).toBeUndefined();
      button('p1').scriptSource+='\nUNKNOWN';
      expect(view([first]).actions?.movies.has(output)??false).toBe(false);
    }
  } finally {rmSync(dir,{recursive:true,force:true});}
});
