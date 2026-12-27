// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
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
