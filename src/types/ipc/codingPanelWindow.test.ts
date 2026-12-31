import { describe, expect, it } from 'vitest';
import type { CodingPanelWindowSyncPayload } from './codingPanelWindow';
import {
  isCodingPanelWindowCommand,
  isCodingPanelWindowSyncPayload,
} from './codingPanelWindow';

const syncPayload: CodingPanelWindowSyncPayload = {
  activeMode: 'code',
  customLayout: {
    id: 'layout-1',
    name: 'Code Panel',
    canvasWidth: 360,
    canvasHeight: 420,
    buttons: [
      {
        id: 'button-1',
        type: 'action',
        name: 'Team A Attack',
        x: 0,
        y: 0,
        width: 120,
        height: 40,
      },
    ],
    buttonLinks: [],
  },
  teamNames: ['Team A', 'Team B'],
  firstTeamName: 'Team A',
  activeActions: [
    {
      action: 'Attack',
      results: ['Success'],
      types: ['Open'],
    },
  ],
  activeRecordings: {
    'Team A Attack': { startTime: 12 },
  },
  primaryAction: 'Team A Attack',
  activeLabelButtons: {
    'button-2': true,
  },
  isRecording: true,
  labelSelections: {
    Attack: {
      Result: 'Success',
    },
  },
  selectedTimelineLabels: [{ group: 'Result', name: 'Success' }],
  statusMessage: null,
  hotkeys: [
    {
      id: 'play-pause',
      label: '再生/停止',
      key: 'Space',
    },
  ],
};

describe('codingPanelWindow IPC guards', () => {
  it('accepts valid sync payloads and commands', () => {
    expect(
      isCodingPanelWindowSyncPayload({
        ...syncPayload,
        codeWindowFilePath: '/tmp/window.stcw',
        codeWindowDocumentId: '1/window',
        codeWindowResumeMode: 'code',
      }),
    ).toBe(true);
    expect(
      isCodingPanelWindowSyncPayload({ ...syncPayload, codeWindowDocumentId: 1 }),
    ).toBe(false);
    expect(
      isCodingPanelWindowCommand({
        type: 'request-sync',
      }),
    ).toBe(true);
    expect(
      isCodingPanelWindowCommand({
        type: 'set-mode',
        mode: 'label',
      }),
    ).toBe(true);
    expect(
      isCodingPanelWindowCommand({
        type: 'hotkey-key-down',
        hotkeyId: 'play-pause',
      }),
    ).toBe(true);
    expect(
      isCodingPanelWindowCommand({
        type: 'custom-button-click',
        buttonId: 'button-1',
      }),
    ).toBe(true);
    expect(
      isCodingPanelWindowCommand({
        type: 'layout-updated',
        layout: syncPayload.customLayout,
      }),
    ).toBe(true);
    expect(
      isCodingPanelWindowCommand({
        type: 'save-layout',
        layout: syncPayload.customLayout,
        saveAs: false,
        filePath: '/tmp/window.stcw',
      }),
    ).toBe(true);
    expect(
      isCodingPanelWindowCommand({
        type: 'label-select',
        actionName: 'Attack',
        groupName: 'Result',
        option: 'Success',
      }),
    ).toBe(true);
  });

  it('rejects invalid payloads and commands', () => {
    expect(
      isCodingPanelWindowSyncPayload({
        ...syncPayload,
        activeRecordings: { broken: { startTime: '12' } },
      }),
    ).toBe(false);
    expect(
      isCodingPanelWindowCommand({
        type: 'custom-button-click',
      }),
    ).toBe(false);
    expect(
      isCodingPanelWindowCommand({
        type: 'set-mode',
        mode: 'invalid',
      }),
    ).toBe(false);
  });
});

it('binds aggregate Code operations to a document and pending recording generation', () => {
  const batch = '3f0d4569-06c1-4376-8c94-bb3dad0488e9';
  const command = { type: 'finish-active-codes', action: 'close', documentId: 'doc', batch };
  expect(isCodingPanelWindowSyncPayload({ ...syncPayload, activeCodeBatch: batch })).toBe(true);
  expect(isCodingPanelWindowCommand(command)).toBe(true);
  expect(isCodingPanelWindowCommand({ ...command, action: 'cancel' })).toBe(true);
  for (const invalid of ['', undefined, false, 'not-a-batch', 123]) {
    expect(isCodingPanelWindowCommand({ ...command, batch: invalid })).toBe(false);
    if (invalid !== undefined)
      expect(isCodingPanelWindowSyncPayload({ ...syncPayload, activeCodeBatch: invalid })).toBe(false);
  }
  for (const invalid of [{ documentId: '' }, { documentId: null }, { action: 'undo' }])
    expect(isCodingPanelWindowCommand({ ...command, ...invalid })).toBe(false);
});

it('accepts only unique nonnegative whole instance counts in owner snapshots', () => {
  const valid = { buttonId: 'button-1', count: 0 };
  const accepts = (instanceCounts: unknown) =>
    isCodingPanelWindowSyncPayload({ ...syncPayload, instanceCounts });
  expect(accepts([valid])).toBe(true);
  for(const possessionReading of [0,59.495,100])
    expect(accepts([{...valid,possessionReading}])).toBe(true);
  for(const possessionReading of [101,-1,NaN,Infinity,'50%',null])
    expect(accepts([{...valid,possessionReading}])).toBe(false);
  for(const extra of [{count:1},{outputColor:'#ff0000'},{metricOutput:'5'},{durationOutput:'5%'},{labelRateBase:1}])
    expect(accepts([{...valid,possessionReading:50,...extra}])).toBe(false);
  for (const count of [-1, 1.25, Infinity, '0', null, Number.MAX_SAFE_INTEGER + 1])
    expect(accepts([{ ...valid, count }])).toBe(false);
  expect(accepts([{ ...valid, count:3, labelRateBase:2 }])).toBe(true);
  expect(accepts([{ ...valid, labelRateBase:0 }])).toBe(true);
  for (const labelRateBase of [-1, 0, null, '1', 1.5, NaN, Number.MAX_SAFE_INTEGER + 1])
    expect(accepts([{ ...valid, count:1, labelRateBase }])).toBe(false);
  for (const extra of [{ durationOutput:'80%' }, { outputColor:'#ff0000' }])
    expect(accepts([{ ...valid, labelRateBase:2, ...extra }])).toBe(false);
  for (const durationOutput of ['0:00:00', '11:59:59', '0%', '1%', '100%', '算出不可', '分母なし'])
    expect(accepts([{ ...valid, durationOutput }])).toBe(true);
  for (const durationOutput of ['0:60:01', '1:00:66', '101%', '00%', '10%\n', 5, null, 'x']) {
    expect(accepts([{ ...valid, durationOutput }])).toBe(false);
    expect(accepts([{ ...valid, durationOutput, outputColor:'#ff0000' }])).toBe(false);
  }
  expect(accepts([valid, valid])).toBe(false);
  expect(accepts([null])).toBe(false);
});

it('validates transient live note identity and single-line text at both IPC boundaries', () => {
  const note = {id: crypto.randomUUID(), text:'a = 進む'};
  const base = {type:'set-live-note',documentId:'doc',batch:crypto.randomUUID()};
  const sync = (liveNote: unknown) => isCodingPanelWindowSyncPayload({
    ...syncPayload, activeRecordings:{ A:{startTime:12, liveNote} },
  });
  expect(isCodingPanelWindowCommand({...base,note})).toBe(true);
  expect(sync(note)).toBe(true);
  for (const invalid of [null,{}, {id:'a',text:'b'}, ...[false,'\0','a\nb','\r', 'a'.repeat(4097)].map(text=>({...note,text}))]){
    expect(isCodingPanelWindowCommand({...base,note:invalid})).toBe(false);
    expect(sync(invalid)).toBe(false);
  }
  expect(isCodingPanelWindowCommand({...base,note,batch:''})).toBe(false);
  expect(isCodingPanelWindowCommand({...base,note,documentId:''})).toBe(false);
});

it('accepts only document-scoped resume modes', () => {
  expect(isCodingPanelWindowSyncPayload({ ...syncPayload, codeWindowResumeMode: 'code' })).toBe(false);
  expect(isCodingPanelWindowSyncPayload({
    ...syncPayload, codeWindowDocumentId: 'doc', codeWindowResumeMode: 'unknown',
  })).toBe(false);
});

it('allows explicit switches through editor and sync but never attaches an imported role', () => {
  const layout = structuredClone(syncPayload.customLayout!);
  const button = layout.buttons[0];
  button.type = 'toggle';
  const command = { type: 'save-layout', layout, saveAs: true };
  expect(isCodingPanelWindowCommand(command)).toBe(true);
  expect(isCodingPanelWindowSyncPayload({ ...syncPayload, customLayout: layout })).toBe(true);
  button.nativeOrigin = { kind: 0, ref: 2, role: 'code' };
  expect(isCodingPanelWindowCommand(command)).toBe(false);
});

it('restricts the tally output to a literal RGB color',()=>{
  for(const outputColor of ['#00ff00',undefined,'url(x)','green','#ff000000',1,null]){
    expect(isCodingPanelWindowSyncPayload({...syncPayload,instanceCounts:[{buttonId:'button-1',count:2,outputColor}]})).toBe(outputColor===undefined||outputColor==='#00ff00');
  }
});

it('accepts one exact period count per button and rejects ambiguous reads', () => {
  const row = {buttonId:'btn', count:1, later:false};
  const valid = (...periodLabels: unknown[]) => isCodingPanelWindowSyncPayload({...syncPayload, periodLabels});
  expect(valid(row)).toBe(true);
  const counts = {buttonId:'z',count:0,phaseCounts:[2,3]};
  expect(valid(row,counts)).toBe(true);
  expect(valid({...counts,later:false})).toBe(false);
  for (const phaseCounts of [[1],[-1,2],[1.5,0],[1,0,2],['1',2]])
    expect(valid({...counts,phaseCounts})).toBe(false);
  expect(valid(row, row)).toBe(false);
  for (const count of [-1, 1.5, NaN, '2']) expect(valid({...row, count})).toBe(false);
  expect(valid({...row, later:1})).toBe(false);
  const click = {type:'custom-button-click', buttonId:'btn'};
  expect(isCodingPanelWindowCommand({...click, periodTitle:'Round 1'})).toBe(true);
  expect(isCodingPanelWindowCommand({...click,periodGroup:'Phase'})).toBe(false);
  expect(isCodingPanelWindowCommand({...click,periodGroup:'Phase',periodTitle:'Area'})).toBe(true);
  expect(isCodingPanelWindowCommand({...click, periodTitle:17})).toBe(false);
});

it('restricts detached scalar previews to inert numeric readings, separate from signals', () => {
  const accepts = (metricOutput: unknown, extra = {}) =>
    isCodingPanelWindowSyncPayload({
      ...syncPayload,
      instanceCounts: [{ buttonId: 'value', count: 0, metricOutput, ...extra }],
    });
  for (const value of ['6.00', '28.5%', '28.5 %', '3件', '3.1 秒', '0:00:00.12', '算出不可'])
    expect(accepts(value)).toBe(true);
  for (const value of ['1:60', '5  %', '5 % SHOW', '1.0\n', 'NaN', 1, '1;SHOW', '2'.repeat(50), null])
    expect(accepts(value)).toBe(false);
  for (const extra of [{ count: 1 }, { labelRateBase: 1 }, { outputColor: '#ffaa00' }, { durationOutput: '50%' }])
    expect(accepts('1.25', extra)).toBe(false);
});

it('requires distinct destination badges and forbids an implicit default on an ambiguous Report command', () => {
  const ticket = 'aaaaaaaa-1111-2222-3333-444444444444';
  const base = {id:'example',name:'Play',down:true,window:'Writer'};
  const choices = [{badge:'aaaaaaaa',ticket}, {badge:'bbbbbbbb'}];
  const accepts = (op:unknown) =>
    isCodingPanelWindowSyncPayload({...syncPayload,statisticalPush:[op]});
  expect(accepts({...base,choices})).toBe(true);
  expect(accepts({...base,choices,ticket})).toBe(false);
  expect(accepts({...base,choices:[choices[0],{badge:'AAAAAAAA'}]})).toBe(false);
  expect(accepts({...base,window:undefined,ticket})).toBe(false);
  expect(accepts({...base,window:undefined,ticket,destination:'Writer · aaaaaaaa'})).toBe(true);
  expect(isCodingPanelWindowCommand({type:'writer-foreground',view:ticket,active:true})).toBe(true);
  expect(isCodingPanelWindowCommand({type:'writer-foreground',view:ticket,active:'false'})).toBe(false);
});

it('accepts only bounded numeric chart readings, isolated from commands and counts', () => {
  const accepts = (chartValues: unknown, extra = {}) =>
    isCodingPanelWindowSyncPayload({
      ...syncPayload,
      instanceCounts: [{ buttonId: 'plot', count: 0, chartValues, ...extra }],
    });
  expect(accepts([0, 12.5, 300])).toBe(true);
  for (const x of [null, [], [null], ['SHOW'], [NaN], [-1], [Infinity], new Array(2), Array(33).fill(0)])
    expect(accepts(x)).toBe(false);
  for (const extra of [{ count: 1 }, { metricOutput: '0' }, { possessionReading: 20 }, { labelRateBase: 2 }, { outputColor: '#abcdef' }, { durationOutput: '50%' }])
    expect(accepts([1], extra)).toBe(false);
});

it('requires a documented target and UUID when a detached link gesture carries an input batch', () => {
  const linkedInputBatch = '3f0d4569-06c1-4376-8c94-bb3dad0488e9';
  const click = { type: 'custom-button-click', documentId: 'doc', buttonId: 'phase', linkedInputBatch };
  expect(isCodingPanelWindowSyncPayload({ ...syncPayload, linkedInputBatch })).toBe(true);
  expect(isCodingPanelWindowSyncPayload({ ...syncPayload, linkedInputBatch, linkedSeekSequence: 0 })).toBe(true);
  expect(isCodingPanelWindowSyncPayload({ ...syncPayload, linkedSeekSequence: 1 })).toBe(false);
  for (const linkedSeekSequence of [-1, 1.25, Number.MAX_VALUE, '2', null]) {
    expect(isCodingPanelWindowSyncPayload({ ...syncPayload, linkedInputBatch, linkedSeekSequence })).toBe(false);
  }
  expect(isCodingPanelWindowCommand(click)).toBe(true);
  expect(isCodingPanelWindowCommand({ ...click, documentId: undefined })).toBe(false);
  expect(isCodingPanelWindowCommand({ ...click, type: 'remove-selected-label' })).toBe(false);
  for (const invalid of ['', false, 'not-a-batch', 12]) {
    expect(isCodingPanelWindowCommand({ ...click, linkedInputBatch: invalid })).toBe(false);
    expect(isCodingPanelWindowSyncPayload({ ...syncPayload, linkedInputBatch: invalid })).toBe(false);
  }
});
