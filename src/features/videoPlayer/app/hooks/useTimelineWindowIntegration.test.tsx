// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { TimelineWindowCommand } from '../../../../types/ipc/timelineWindow';
import { useTimelineWindowIntegration } from './useTimelineWindowIntegration';
import { useTimelineSelection } from './useTimelineSelection';
import { useTimelineSessionController } from './useTimelineSessionController';
import {
  readTimelineFile,
  writeTimelineFile,
} from '../gateways/timelineImportExportGateway';
import {
  syncTimelineWindow,
  syncTimelineWindowClock,
} from '../gateways/timelineWindowGateway';

vi.mock('../gateways/timelineImportExportGateway', () => ({
  readTimelineFile: vi.fn(),
  writeTimelineFile: vi.fn(),
}));

const bus = vi.hoisted(() => ({
  receive: (_command: TimelineWindowCommand): void => {},
  unsubscribe: vi.fn(),
  visibility: (_isOpen: boolean): void => {},
  native: null as { seekCommandTime: number; finishPreview: () => void } | null,
}));
vi.mock('../../shared/nativePlayback/nativePlaybackRegistry', () => ({
  getNativePlayback: () => bus.native,
}));
vi.mock('./usePlaybackAudioSelections', () => {
  const empty: never[] = [];
  return { usePlaybackAudioSelections: () => empty };
});
vi.mock('../gateways/timelineWindowGateway', () => ({
  openTimelineWindow: vi.fn(async () => {}),
  closeTimelineWindow: vi.fn(async () => {}),
  syncTimelineWindow: vi.fn(),
  syncTimelineWindowClock: vi.fn(),
  subscribeTimelineWindowVisibility: (listener: typeof bus.visibility) => {
    bus.visibility = listener;
    return () => {};
  },
  subscribeTimelineWindowCommand: (listener: typeof bus.receive) => {
    bus.receive = listener;
    return bus.unsubscribe;
  },
}));
const makeParams = () => {
  const params: Parameters<typeof useTimelineWindowIntegration>[0] = {
    isFileSelected: true,
    timelineEditable: true,
    timeline: [],
    rows: [],
    maxSec: 300,
    currentTime: 40,
    isPlaying: false,
    playbackRate: 1,
    selectedIds: [],
    selectionRequestId: null,
    getDocumentId: () => '00000000-0000-4000-8000-000000000001:1',
    canEditTimeline: () => true,
    onSelectionRequest: vi.fn(),
    teamNames: [],
    videoSources: ['synthetic.mp4'],
    hotkeys: [],
    hotkeyHandlers: {},
    hotkeyKeyUpHandlers: {},
    onAngleSyncCommand: vi.fn(),
    onAngleSyncSeekRelative: vi.fn(),
    onSeek: vi.fn(),
    onSelectionChange: vi.fn(),
    onDeleteItems: vi.fn(),
    onUpdateMemo: vi.fn(),
    onUpdateRange: vi.fn(),
    onUpdateItem: vi.fn(),
    onBulkUpdateItems: vi.fn(),
    onSplitItem: vi.fn(),
    onMergeItems: vi.fn(),
    onDuplicateItem: () => null,
    onCreateItem: vi.fn(),
    onAddRow: vi.fn(),
    onUpdateRow: vi.fn(),
    onMoveRow: vi.fn(),
    onDeleteRows: vi.fn(),
    onPasteItems: () => [],
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onAddToPlaylist: vi.fn(),
  };
  return params;
};
const make = () => {
  const params = makeParams();
  return {
    params,
    ...renderHook(useTimelineWindowIntegration, { initialProps: params }),
  };
};
afterEach(() => {
  vi.clearAllMocks();
  bus.native = null;
});

it('finishes the held preview on window close only for the same native owner', () => {
  const f = make();
  const first = { seekCommandTime: 40, finishPreview: vi.fn() };
  bus.native = first;
  act(() => bus.receive({ type: 'seek', time: 50, seekMode: 'preview' }));
  act(() => bus.visibility(false));
  expect(first.finishPreview).toHaveBeenCalledOnce();
  act(() => bus.receive({ type: 'seek', time: 60, seekMode: 'preview' }));
  const second = { seekCommandTime: 0, finishPreview: vi.fn() };
  bus.native = second;
  act(() => bus.visibility(false));
  expect(first.finishPreview).toHaveBeenCalledOnce();
  expect(second.finishPreview).not.toHaveBeenCalled();
  f.unmount();
});

it('routes every relative IPC command before a React commit and cleans up the listener', () => {
  const f = make();
  act(() => {
    for (let n = 0; n < 3; n++)
      bus.receive({ type: 'seek-relative', seconds: 10 });
  });
  expect(f.params.onSeek).toHaveBeenNthCalledWith(1, 50);
  expect(f.params.onSeek).toHaveBeenNthCalledWith(2, 60);
  expect(f.params.onSeek).toHaveBeenNthCalledWith(3, 70);
  f.unmount();
  expect(bus.unsubscribe).toHaveBeenCalledOnce();
});

it('invalidates old relative input when owner clocks commit away and back without another command', () => {
  const f = make();
  act(() => bus.receive({ type: 'seek-relative', seconds: 10 }));
  f.rerender({ ...f.params, currentTime: 50 });
  f.rerender({ ...f.params, currentTime: 40 });
  act(() => bus.receive({ type: 'seek-relative', seconds: 10 }));
  expect(f.params.onSeek).toHaveBeenLastCalledWith(50);
  f.unmount();
});

it('invalidates pending input when the document closes and reopens at the same position', () => {
  const f = make();
  act(() => bus.receive({ type: 'seek-relative', seconds: 10 }));
  f.rerender({ ...f.params, isFileSelected: false });
  f.rerender(f.params);
  act(() => bus.receive({ type: 'seek-relative', seconds: 10 }));
  expect(f.params.onSeek).toHaveBeenLastCalledWith(50);
  f.unmount();
});

it('delegates manual relative input to its transport without using the global clock', () => {
  const f = make();
  f.rerender({
    ...f.params,
    angleSync: {
      angles: [{ name: 'One', point: null }],
      selected: 0,
      busy: false,
      saving: false,
      analyzing: false,
      changed: false,
      canMark: false,
      canAlign: false,
      frameAvailable: true,
      message: '',
    },
  });
  act(() => {
    bus.receive({ type: 'seek-relative', seconds: 10 });
    bus.receive({ type: 'seek-relative', seconds: -1 });
  });
  expect(f.params.onAngleSyncSeekRelative).toHaveBeenNthCalledWith(1, 10);
  expect(f.params.onAngleSyncSeekRelative).toHaveBeenNthCalledWith(2, -1);
  expect(f.params.onSeek).not.toHaveBeenCalled();
  f.unmount();
});

it('supersedes a late clock timer with the latest frame without a duplicate or stale document send', async () => {
  vi.useFakeTimers();
  const params = makeParams();
  const f = renderHook(useTimelineWindowIntegration, { initialProps: params });
  try {
    await act(async () => {});
    vi.mocked(syncTimelineWindowClock).mockClear();
    f.rerender({ ...params, currentTime: 41 });
    // A busy renderer gets the next frame before the due timer runs.
    vi.setSystemTime(Date.now() + 110);
    f.rerender({ ...params, currentTime: 42 });
    expect(syncTimelineWindowClock).toHaveBeenCalledTimes(1);
    expect(
      vi.mocked(syncTimelineWindowClock).mock.lastCall?.[0].currentTime,
    ).toBe(42);
    act(() => {
      vi.advanceTimersByTime(90);
    });
    expect(syncTimelineWindowClock).toHaveBeenCalledTimes(1);
    f.rerender({ ...params, currentTime: 43 });
    f.rerender({ ...params, currentTime: 44 });
    act(() => {
      vi.advanceTimersByTime(80);
    });
    expect(
      vi.mocked(syncTimelineWindowClock).mock.lastCall?.[0].currentTime,
    ).toBe(44);
    f.rerender({ ...params, currentTime: 45 });
    f.rerender({ ...params, isFileSelected: false });
    act(() => {
      vi.advanceTimersByTime(80);
    });
    expect(syncTimelineWindowClock).toHaveBeenCalledTimes(3);
  } finally {
    f.unmount();
    vi.useRealTimers();
  }
});

it('sends only clock updates after opening a new live document until selection or media changes', async () => {
  const params = makeParams();
  let owner = params.getDocumentId();
  const getDocumentId = () => owner;
  const liveCapture = {
    availableEndSeconds: 45,
    following: true,
    interrupted: false,
  };
  const f = renderHook(
    (currentTime: number) => {
      const selection = useTimelineSelection(getDocumentId);
      useTimelineWindowIntegration({
        ...params,
        getDocumentId,
        currentTime,
        liveCapture,
        isPlaying: true,
        selectedIds: selection.selectedTimelineIdList,
        selectionRequestId: selection.selectionRequestId,
        onSelectionRequest: selection.applySelectionRequest,
      });
      return selection;
    },
    { initialProps: 30 },
  );
  await act(async () => {});
  act(() => f.result.current.setSelectedTimelineIdList(['previous']));
  owner = owner.replace(/:1$/, ':2');
  f.rerender(31);
  expect(vi.mocked(syncTimelineWindow).mock.lastCall?.[0]).toMatchObject({
    documentId: owner,
    selectedIds: [],
    selectionRequestId: null,
  });
  vi.mocked(syncTimelineWindow).mockClear();
  vi.mocked(syncTimelineWindowClock).mockClear();
  for (const time of [31.1, 31.2, 31.3]) f.rerender(time);
  await vi.waitFor(() =>
    expect(
      vi.mocked(syncTimelineWindowClock).mock.lastCall?.[0].currentTime,
    ).toBe(31.3),
  );
  expect(syncTimelineWindow).not.toHaveBeenCalled();
  act(() => f.result.current.setSelectedTimelineIdList(['new']));
  expect(vi.mocked(syncTimelineWindow).mock.lastCall?.[0]).toMatchObject({
    selectedIds: ['new'],
    currentTime: 31.3,
  });
  const sent = vi.mocked(syncTimelineWindow).mock.calls.length;
  act(() => bus.receive({ type: 'request-sync' }));
  expect(syncTimelineWindow).toHaveBeenCalledTimes(sent + 1);
  f.unmount();
});

it('publishes selection and its receipt from the same committed owner state', async () => {
  const params = makeParams();
  const requestId = '00000000-0000-4000-8000-000000000002';
  const f = renderHook(() => {
    const selection = useTimelineSelection(params.getDocumentId);
    useTimelineWindowIntegration({
      ...params,
      selectedIds: selection.selectedTimelineIdList,
      selectionRequestId: selection.selectionRequestId,
      onSelectionRequest: selection.applySelectionRequest,
    });
    return selection;
  });
  await act(async () => {});
  vi.mocked(syncTimelineWindow).mockClear();
  act(() =>
    bus.receive({
      type: 'selection-change',
      documentId: params.getDocumentId(),
      requestId,
      ids: ['one', 'two'],
    }),
  );
  const receipts = vi
    .mocked(syncTimelineWindow)
    .mock.calls.map(([value]) => value);
  expect(receipts.length).toBeGreaterThan(0);
  expect(
    receipts.every(
      (value) =>
        value.selectionRequestId === requestId &&
        value.selectedIds.join(',') === 'one,two',
    ),
  ).toBe(true);
  act(() => f.result.current.setSelectedTimelineIdList(['two']));
  expect(vi.mocked(syncTimelineWindow).mock.calls.at(-1)?.[0]).toMatchObject({
    selectionRequestId: requestId,
    selectedIds: ['two'],
  });
  f.unmount();
});
it('rejects old document selection and deletion synchronously before the replacement commit', () => {
  const params = makeParams();
  let documentId = params.getDocumentId();
  params.getDocumentId = () => documentId;
  const f = renderHook(useTimelineWindowIntegration, { initialProps: params });
  const previous = documentId;
  documentId = documentId.replace(':1', ':2');
  act(() => {
    bus.receive({
      type: 'selection-change',
      documentId: previous,
      requestId: '00000000-0000-4000-8000-000000000002',
      ids: ['one'],
    });
    bus.receive({ type: 'delete-items', documentId: previous, ids: ['one'] });
    bus.receive({ type: 'strip-contents', documentId: previous, ids: ['one'] });
  });
  expect(params.onSelectionRequest).not.toHaveBeenCalled();
  expect(params.onDeleteItems).not.toHaveBeenCalled();
  expect(params.onBulkUpdateItems).not.toHaveBeenCalled();
  f.unmount();
});
it('does not emit a delayed open confirmation after owner unmount', async () => {
  const f = make();
  f.unmount();
  vi.mocked(syncTimelineWindow).mockClear();
  await act(async () => {});
  expect(syncTimelineWindow).not.toHaveBeenCalled();
});

it('does not let an old selection callback modify a replacement document', () => {
  let documentId = '00000000-0000-4000-8000-000000000001:1';
  const getDocumentId = () => documentId;
  const f = renderHook(() => useTimelineSelection(getDocumentId));
  const stale = f.result.current;
  act(() => f.result.current.setSelectedTimelineIdList(['one']));
  documentId = documentId.replace(':1', ':2');
  f.rerender();
  act(() => {
    stale.setSelectedTimelineIdList(['old']);
    stale.applySelectionRequest(
      '00000000-0000-4000-8000-000000000001:1',
      '00000000-0000-4000-8000-000000000002',
      ['old'],
    );
  });
  expect(f.result.current.selectedTimelineIdList).toEqual([]);
  expect(f.result.current.selectionRequestId).toBeNull();
  f.unmount();
});

it.each<{ ids: string[] }>([
  { ids: ['replacement'] },
  { ids: [] },
  { ids: ['previous'] },
])(
  'publishes only the adopted replacement content and clears old selection: $ids',
  async ({ ids: replacementIds }) => {
    const params = makeParams();
    const document = (ids: string[]): string =>
      JSON.stringify({
        version: 2,
        rows: [],
        instances: ids.map((id) => ({
          id,
          actionName: `Action ${id}`,
          startTime: 0,
          endTime: 1,
          memo: '',
        })),
      });
    vi.mocked(readTimelineFile)
      .mockResolvedValueOnce(document(['previous']))
      .mockResolvedValueOnce(document(replacementIds));
    vi.mocked(writeTimelineFile).mockResolvedValue(true);
    const f = renderHook(() => {
      const owner = useTimelineSessionController();
      useTimelineWindowIntegration({
        ...params,
        timelineEditable: owner.timelineEditable,
        timeline: owner.timeline,
        rows: owner.timelineRows,
        selectedIds: owner.selectedTimelineIdList,
        selectionRequestId: owner.selectionRequestId,
        getDocumentId: owner.getDocumentId,
        canEditTimeline: owner.canEditTimeline,
        onSelectionRequest: owner.applySelectionRequest,
        onDeleteItems: owner.deleteTimelineDatas,
      });
      return owner;
    });
    await act(async () =>
      f.result.current.setTimelineFilePath('/synthetic/previous.json'),
    );
    expect(f.result.current.timeline.map((item) => item.id)).toEqual([
      'previous',
    ]);
    act(() => f.result.current.setSelectedTimelineIdList(['previous']));
    vi.mocked(syncTimelineWindow).mockClear();
    await act(async () =>
      f.result.current.setTimelineFilePath('/synthetic/replacement.json'),
    );
    const owner = f.result.current.getDocumentId();
    const packets = vi
      .mocked(syncTimelineWindow)
      .mock.calls.map(([payload]) => payload)
      .filter((payload) => payload.documentId === owner);
    expect(packets.length).toBeGreaterThan(0);
    for (const payload of packets) {
      expect(
        payload.timeline.every((item) => replacementIds.includes(item.id)),
      ).toBe(true);
      expect(
        payload.rows.every((row) =>
          replacementIds.some((id) => row.name === `Action ${id}`),
        ),
      ).toBe(true);
      expect(payload.selectedIds).toEqual([]);
    }
    expect(packets.at(-1)?.timeline.map((item) => item.id)).toEqual(
      replacementIds,
    );
    expect(
      f.result.current.timelineRows.every((row) =>
        replacementIds.some((id) => row.name === `Action ${id}`),
      ),
    ).toBe(true);
    f.unmount();
  },
);

it('sends only matching instances from the active Find document in the requested order', () => {
  const f = make();
  const one = {
    id: 'one',
    actionName: 'Lineout',
    startTime: 1,
    endTime: 2,
    memo: '',
  };
  const two = { ...one, id: 'two', startTime: 3, endTime: 4 };
  f.rerender({ ...f.params, timeline: [one, two] });
  act(() =>
    bus.receive({
      type: 'add-to-playlist',
      documentId: '00000000-0000-4000-8000-000000000002:1',
      ids: ['one'],
    }),
  );
  expect(f.params.onAddToPlaylist).not.toHaveBeenCalled();
  act(() =>
    bus.receive({
      type: 'add-to-playlist',
      documentId: f.params.getDocumentId(),
      ids: ['two', 'removed', 'one'],
    }),
  );
  expect(f.params.onAddToPlaylist).toHaveBeenCalledWith([two, one], [one, two]);
  f.unmount();
});

it('resolves a Report return at the current playback owner and rejects stale, foreign or busy sources',()=>{
 const f=make();
 const item={id:'one',actionName:'A',startTime:1.25,endTime:4,memo:'keep'};
 const params={...f.params,frontTimelineName:'First',timeline:[item]};
 f.rerender(params);
 const locate=():Extract<TimelineWindowCommand,{action:'locate'}>=>{
   const latest=vi.mocked(syncTimelineWindow).mock.calls.at(-1)![0];
   return {type:'report-evidence',action:'locate',documentId:params.getDocumentId(),source:'First',ids:['one'],syncVersion:latest.syncVersion};
 };
 act(()=>bus.receive({type:'report-subscribe',active:true}));
 const cmd=locate();
 expect(vi.mocked(syncTimelineWindow).mock.calls.at(-1)![0].reportCanLocate).toBe(true);
 act(()=>{
  bus.receive({...cmd,source:'Other'});
  bus.receive({...cmd,documentId:'foreign'});
  bus.receive({...cmd,ids:['missing']});
 });
 f.rerender({...params,timeline:[{...item,startTime:2}]});
 act(()=>bus.receive(cmd));
 for(const blocked of [{isPlaying:true},{reportPlaybackBusy:true},{timeline:[item,item]},{canEditTimeline:()=>false}]){
   f.rerender({...params,...blocked});
   act(()=>bus.receive(locate()));
 }
 expect(params.onSeek).not.toHaveBeenCalled();
 expect(params.onSelectionRequest).not.toHaveBeenCalled();
 f.rerender(params);
 act(()=>bus.receive(locate()));
 expect(params.onSeek).toHaveBeenCalledWith(1.25);
 expect(params.onSelectionRequest).toHaveBeenCalledWith(cmd.documentId,expect.any(String),['one']);
 act(()=>bus.receive({type:'report-subscribe',active:false}));
 act(()=>bus.receive(locate()));
 expect(params.onSeek).toHaveBeenCalledTimes(1);
 expect(params.onUpdateItem).not.toHaveBeenCalled();
 f.unmount();
});

it('keeps simultaneous Report targets, evidence and unsubscribe isolated despite identical scene IDs', () => {
  const f = make();
  const item = {
    id: 'one',
    actionName: 'A',
    startTime: 1,
    endTime: 4,
    memo: '',
  };
  const other = { ...item, startTime: 2 };
  const params = {
    ...f.params,
    frontTimelineName: 'First',
    timeline: [item],
    onReviewInstances: vi.fn(),
    reportCollection: {
      version: 3 as const,
      active: 'First',
      timelines: [
        {
          name: 'First',
          document: { version: 2 as const, instances: [item], rows: [] },
        },
        {
          name: 'Other',
          document: { version: 2 as const, instances: [other], rows: [] },
        },
      ],
    },
  };
  f.rerender(params);
  const documentId = params.getDocumentId();
  const receive = (command: TimelineWindowCommand) =>
    act(() => bus.receive(command));
  const play = (reportView: number, source: string) =>
    receive({
      type: 'report-evidence',
      action: 'play',
      ids: ['one'],
      documentId,
      source,
      reportView,
    });
  receive({ type: 'report-subscribe', active: true, reportView: 3 });
  receive({
    type: 'report-subscribe',
    active: true,
    reportView: 5,
    target: 'Other',
  });
  const sources = () =>
    vi
      .mocked(syncTimelineWindow)
      .mock.calls.slice(-2)
      .map(([p]) => [p.reportView, p.frontTimelineName]);
  expect(sources()).toEqual([
    [3, 'First'],
    [5, 'Other'],
  ]);
  play(3, 'Other');
  play(5, 'First');
  expect(params.onReviewInstances).not.toHaveBeenCalled();
  play(5, 'Other');
  play(3, 'First');
  expect(
    params.onReviewInstances.mock.calls.map(([items]) => items[0].startTime),
  ).toEqual([2, 1]);
  receive({
    type: 'report-switch-source',
    reportView: 3,
    documentId,
    name: 'Other',
  });
  expect(sources()).toEqual([
    [3, 'Other'],
    [5, 'Other'],
  ]);
  receive({ type: 'report-subscribe', active: false, reportView: 5 });
  play(5, 'Other');
  play(3, 'Other');
  expect(params.onReviewInstances).toHaveBeenCalledTimes(3);
  f.unmount();
});

it('strips only a complete selection on the still editable originating timeline', () => {
  const params = makeParams();
  params.timeline = [{ id:'one',startTime:1,endTime:3,memo:'note',actionName:'Play',reviewFlags:['Check'] }];
  const f = renderHook(useTimelineWindowIntegration, { initialProps: params });
  const command = {type:'strip-contents' as const,documentId:params.getDocumentId(),ids:['one']};
  act(()=> {
    bus.receive({...command,documentId:command.documentId.replace(':1',':0')});
    bus.receive({...command,ids:['one','gone']});
  });
  expect(params.onBulkUpdateItems).not.toHaveBeenCalled();
  act(()=>bus.receive(command));
  expect(params.onBulkUpdateItems).toHaveBeenCalledWith(['one'],{labels:[],reviewFlags:[],memo:''});
  f.rerender({...params,canEditTimeline:()=>false});
  act(()=>bus.receive(command));
  expect(params.onBulkUpdateItems).toHaveBeenCalledTimes(1);
  f.unmount();
});

it('counts only requested timelines and sends no scene data for an offscreen aggregate', () => {
  const f = make();
  const base = { id:'same',actionName:'Set',startTime:0,endTime:2,memo:'' };
  const active = {...base, labels:[{name:'OK',group:'A'},{name:'OK',group:'B'}]};
  const other = {...active, memo:'not returned'};
  const params = {
    ...f.params, frontTimelineName:'One', timeline:[active],
    reportCollection:{version:3 as const,active:'One',timelines:['One','Two','Three'].map(name=>({
      name,document:{version:2 as const, instances:[name==='One'?base:other],rows:[]},
    }))},
  };
  f.rerender(params);
  const documentId = params.getDocumentId();
  const q = {timelines:['One','Two'],row:'Set',label:'OK'};
  const zero = {...q,label:'Unknown'};
  const missing = {...q,timelines:['One','Missing']};
  const receive = (command:TimelineWindowCommand) => act(()=>bus.receive(command));
  const request = {type:'report-count-queries' as const, reportView:3, documentId, queries:[q,zero,missing]};
  receive({type:'report-subscribe',active:true,reportView:3});
  receive({type:'report-subscribe',active:true,reportView:5});
  const last = () => vi.mocked(syncTimelineWindow).mock.calls.slice(-2).map(([p])=>p.openReport);
  receive({...request,documentId:'foreign'});
  expect(last()[0]?.named).toBeUndefined();
  receive(request);
  expect(last()[0]?.named).toEqual([[q,2],[zero,0]]);
  expect(last()[1]?.named).toBeUndefined();
  expect(JSON.stringify(last())).not.toContain('not returned');
  expect(last()[0]?.total).toBe(3);
  f.rerender({...params,timeline:[{...active,labels:[]}]});
  expect(last()[0]?.named).toEqual([[q,1],[zero,0]]);
  receive({type:'report-subscribe',active:false,reportView:3});
  receive(request);
  receive({type:'report-subscribe',active:true,reportView:3});
  expect(last()[1]?.named).toBeUndefined();
  f.unmount();
});
