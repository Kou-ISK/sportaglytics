// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {makeNativeDraft} from '../../../../electron/src/sportscodeWindow/nativeDraft';
import { afterEach, expect, it, vi } from 'vitest';
import { namedCounts } from '../../../shared/timeline/namedCounts';
import { summarizeOpen, validOpenReport } from '../../../shared/timeline/openReport';
import { readOpenOutput } from '../../../shared/codeWindowScript/openOutput';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import { CodeWindowReportPane } from './CodeWindowReportPane';
import { sendTimelineWindowCommand } from './gateways/timelineWindowGateway';

let reply: (source: TimelineWindowSyncPayload) => void;
vi.mock('./gateways/timelineWindowGateway', () => ({
  sendTimelineWindowCommand: vi.fn(),
  subscribeTimelineWindowSync: (cb: typeof reply) => {
    reply = cb;
    return () => {};
  },
}));
afterEach(cleanup);
const period = {group:'Period', name:'Second'};
const phase = {group:'Phase', name:'Attack'};
const query = {timelines:['One', 'Two, B'], row:'Event', pairs:[period, phase]};
const expression = 'COUNT "Period":"Second" AND "Phase":"Attack" FROM "One", "Two, B" WHERE ROW = "Event"';
const script = 'IF ("One" OPEN, SHOW ' + expression + ')';
const item = {
  id:'same', actionName:'Event', startTime:5, endTime:6, memo:'hidden', labels:[period, phase],
};
const input = [item, {...item, id:'wrong', labels:[period, {...phase,group:'Other'}]}];
const collection = {
  version:3 as const, active:'One', timelines: ['One','Two, B','Third'].map(name => ({
    name, document: { version:2 as const, rows:[], instances:[name==='One' ? {...item, labels:[]} : item] },
  })),
};

it('requests only open, document-scoped results and withdraws the count on close', () => {
  const layout = {
    id:'layout', name:'Review', canvasWidth:300, canvasHeight:100,
    buttons:[{id:'id', type:'inactive' as const, x:0,y:0,width:60,height:30,
      name:'Event total', scriptSource:script}],
  };
  const change = vi.fn();
  const doc = '00000000-0000-4000-8000-000000000001:1';
  const send = (openReport: TimelineWindowSyncPayload['openReport']) => act(() => reply({
    documentId:doc, timeline:input, frontTimelineName:'One', syncVersion:1,
    selectionRequestId:null, rows:[], maxSec:10, currentTime:1, isPlaying:false,
    playbackRate:1, selectedIds:[], teamNames:[], videoSources:['wide','tight'],
    hotkeys:[], updatedAt:0, openReport,
  }));
  render(<CodeWindowReportPane layout={layout} onChange={change} editable />);
  const closed = { names:['Third'], rows:[], total:0 };
  send(closed);
  const request = {type:'report-count-queries', documentId:doc, queries:[query]};
  expect(sendTimelineWindowCommand).not.toHaveBeenCalledWith(request);
  expect(screen.queryByText('Event total')).toBeNull();
  const open = summarizeOpen('One',input,collection)!;
  send(open);
  expect(sendTimelineWindowCommand).toHaveBeenCalledWith(request);
  expect(screen.getByText('算出不可')).toBeTruthy();
  const named = namedCounts('One',input,collection,[query]);
  expect(named).toEqual([[query,2]]);
  expect(JSON.stringify(named)).not.toContain('hidden');
  expect(validOpenReport({...open,named})).toBe(true);
  send({...open,named});
  const card = within(screen.getByRole('region',{name:'Event total'}));
  expect(card.getByText('2件')).toBeTruthy();
  expect(card.queryByRole('button')).toBeNull();
  send(closed);
  expect(screen.queryByText('2件')).toBeNull();
  expect(sendTimelineWindowCommand).toHaveBeenLastCalledWith({...request, queries:[]});
  expect(change).not.toHaveBeenCalled();
});

it('does not use partial timelines or repeated group matches for a count', () => {
  const single = {...query, pairs:[period]};
  const none = {...query, pairs:[period, {...phase,name:'Missing'}]};
  const ambiguous = [{...item,labels:[period,phase,period]}];
  expect(namedCounts('One',ambiguous,collection,[query,single,none])).toEqual([[single,2],[none,0]]);
  expect(namedCounts('One',input,undefined,[query])).toEqual([]);
  expect(readOpenOutput(script)).toEqual({kind:'named',request:query,whenOpen:'One'});
  expect(readOpenOutput(script.replace(' AND "Phase":"Attack"',''))).toEqual({
    kind:'named', request:single, whenOpen:'One',
  });
  for (const text of [script + ' EXIT',script.replace('Phase','Period'),
    script.replace('SHOW COUNT','SHOW'),script.replace('OPEN','CLOSED'),
    script.replace('Event")','Event", PUSH BUTTON DOWN)')])
    expect(readOpenOutput(text)).toBeUndefined();
});

it('binds filtered ALL to one validated name set, drops stale results and never truncates', () => {
  const scriptSource = '$n = ' + expression.replace('"One", "Two, B"', 'ALL TIMELINES') +
    '\nIF ("One" OPEN, SHOW $n)';
  const layout = {
    id:'guarded', name:'Review', canvasWidth:300, canvasHeight:100,
    buttons:[{id:'id', type:'inactive' as const, x:0,y:0,width:60,height:30,
      name:'Full set', scriptSource}],
  };
  const doc = '00000000-0000-4000-8000-000000000001:2';
  const change = vi.fn();
  const send = (openReport: TimelineWindowSyncPayload['openReport']) => act(() => reply({
    documentId:doc, timeline:input, frontTimelineName:'One', syncVersion:1,
    selectionRequestId:null, rows:[], maxSec:10, currentTime:1, isPlaying:false,
    playbackRate:1, selectedIds:[], teamNames:[], videoSources:['wide','tight'],
    hotkeys:[], updatedAt:0, openReport,
  }));
  render(<CodeWindowReportPane layout={layout} onChange={change} editable />);
  const open = summarizeOpen('One',input,collection)!;
  const all = {...query,timelines:open.names};
  const request = {type:'report-count-queries', documentId:doc, queries:[all]};
  send(open);
  expect(sendTimelineWindowCommand).toHaveBeenLastCalledWith(request);
  const named = namedCounts('One',input,collection,[all]);
  expect(named).toEqual([[all,3]]);
  send({...open,named});
  expect(screen.getByText('3件')).toBeTruthy();
  send({...open,names:query.timelines});
  expect(screen.queryByText('3件')).toBeNull();
  expect(sendTimelineWindowCommand).toHaveBeenLastCalledWith({...request,queries:[query]});
  send({...open,names:['One',...Array.from({length:16},(_,i)=>'Set'+i)]});
  expect(screen.getByText('算出不可')).toBeTruthy();
  expect(sendTimelineWindowCommand).toHaveBeenLastCalledWith({...request,queries:[]});
  send({...open,names:['Two, B']});
  expect(screen.queryByText('Full set')).toBeNull();
  expect(change).not.toHaveBeenCalled();
});

it('uses only confirmed timeline absence for NOT OPEN and withdraws both outputs on re-open', () => {
  const notice = 'IF ("Third" NOT OPEN, SHOW "Missing period")';
  const guarded = '$n=' + expression + '\nIF ("Third" NOT OPEN, SHOW $n)';
  const layout = {
    id:'negative', name:'Summary', canvasWidth:400, canvasHeight:120,
    buttons:[notice,guarded].map((scriptSource,i)=>({
      id:'out'+i, type:'inactive' as const, x:100*i,y:0,width:90,height:30,
      name:i ? 'Count':'Notice', scriptSource,
    })),
  };
  const change = vi.fn();
  const documentId = '00000000-0000-4000-8000-000000000009:1';
  const send = (openReport:TimelineWindowSyncPayload['openReport'])=>act(()=>reply({
    documentId,timeline:input,frontTimelineName:'One',syncVersion:1,selectionRequestId:null,
    rows:[],maxSec:12,currentTime:0,isPlaying:false,playbackRate:1,selectedIds:[],
    teamNames:[],videoSources:['one','two'],hotkeys:[],updatedAt:0,openReport,
  }));
  vi.mocked(sendTimelineWindowCommand).mockClear();
  render(<CodeWindowReportPane layout={layout} onChange={change} editable />);
  const request={type:'report-count-queries',documentId,queries:[query]};
  const full=summarizeOpen('One',input,collection)!;
  for(const unknown of [undefined,{...full,names:[]},{...full,names:['One','One']},full]){
    send(unknown);
    expect(screen.queryByText('Missing period')).toBeNull();
    expect(sendTimelineWindowCommand).not.toHaveBeenCalledWith(request);
  }
  const other={...collection,timelines:collection.timelines.slice(0,2)};
  const partial=summarizeOpen('One',input,other)!;
  send(partial);
  expect(screen.getByText('Missing period')).toBeTruthy();
  expect(sendTimelineWindowCommand).toHaveBeenCalledWith(request);
  const named=namedCounts('One',input,other,[query]);
  send({...partial,named});
  expect(screen.getByText('2件')).toBeTruthy();
  send({...full,named});
  expect(screen.queryByText('Missing period')).toBeNull();
  expect(screen.queryByText('2件')).toBeNull();
  expect(sendTimelineWindowCommand).toHaveBeenLastCalledWith({...request,queries:[]});
  expect(change).not.toHaveBeenCalled();
});

it.each(['periodFilter','periodPair'])('shows a native observer as a read-only Report filter only for the verified draft %s', file => {
  const dir=mkdtempSync(join(tmpdir(),'report-choice-'));
  try {
    execFileSync(process.platform==='win32'?'python':'python3',['-B','scripts/tests/synthetic-links.py',dir]);
    const {layout}=makeNativeDraft(readFileSync(join(dir,file)),'Synthetic');
    const draft=JSON.parse(JSON.stringify(layout)) as typeof layout;
    const change=vi.fn();
    const pane=()=> <CodeWindowReportPane layout={draft} observerSource={layout} onChange={change} editable/>;
    const {rerender}=render(pane());
    const timeline=[{...item,actionName:'A',startTime:0,endTime:3,labels:[{name:'Early'}]}];
    if(file==='periodPair') timeline.push({...timeline[0],id:'other',actionName:'B',startTime:3,endTime:5});
    act(()=>reply({
      documentId:'00000000-0000-4000-8000-000000000001:1',timeline,frontTimelineName:'One',syncVersion:1,
      selectionRequestId:null,rows:[],maxSec:10,currentTime:1,isPlaying:false,
      playbackRate:1,selectedIds:[],teamNames:[],videoSources:['wide','tight'],hotkeys:[],updatedAt:0,
    }));
    const filter=()=>screen.queryByRole('region',{name:'ラベル絞り込み · A'});
    if (file==='periodPair') {
      expect(screen.getAllByText(/60%/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/40%/).length).toBeGreaterThan(0);
    }
    const card=within(filter()!);
    fireEvent.click(card.getByRole('button',{name:'Early'}));
    expect(card.getByText(/1回/)).toBeTruthy();
    expect(change).not.toHaveBeenCalled();
    rerender(<CodeWindowReportPane layout={{...draft,buttons:draft.buttons.map(b=>
      b.scriptIdentifier==='p1'?{...b,scriptSource:b.scriptSource+'\n// changed'}:b)}} observerSource={layout} onChange={change} editable/>);
    expect(filter()).toBeNull();
  } finally {rmSync(dir,{recursive:true,force:true});}
});
