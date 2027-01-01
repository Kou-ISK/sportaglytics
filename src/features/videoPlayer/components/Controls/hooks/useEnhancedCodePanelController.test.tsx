// @vitest-environment jsdom
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {makeNativeDraft} from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { documentLayout } from '../dynamicToggle.fixture';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CodingPanelWindowCommand } from '../../../../../types/ipc/codingPanelWindow';
import { useEnhancedCodePanelController } from './useEnhancedCodePanelController';
const state = vi.hoisted(() => ({
  command: (_command: CodingPanelWindowCommand): void => {},
  settings: {},
}));
vi.mock('../../../../../contexts/ActionPresetContext', () => ({
  useActionPreset: () => ({
    activeActions: [{ action: 'Attack', types: [], results: [], groups: [] }],
  }),
}));
vi.mock('../../../../../hooks/useSettings', () => ({
  useSettings: () => ({ settings: state.settings }),
}));
vi.mock('./useCodingPanelCommands', () => ({
  useCodingPanelCommands: (
    callback: (command: CodingPanelWindowCommand) => void,
  ): void => {
    state.command = callback;
  },
}));
afterEach(cleanup);
it('blocks coding commands during read failure and does not carry a pending recording into the next loaded document', () => {
  const add = vi.fn();
  const props = { codingTime: 10, documentEditable: true, documentRevision: 1 };
  const hook = renderHook(
    (input) =>
      useEnhancedCodePanelController({
        ...input,
        addTimelineData: add,
        teamNames: ['Coral'],
      }),
    { initialProps: props },
  );
  act(() => hook.result.current.triggerAction('Coral', 'Attack'));
  expect(hook.result.current.viewProps.isRecording).toBe(true);
  hook.rerender({ ...props, documentEditable: false, documentRevision: 2 });
  expect(hook.result.current.viewProps.isRecording).toBe(false);
  act(() => {
    hook.result.current.triggerAction('Coral', 'Attack');
    state.command({
      type: 'action-click',
      teamName: 'Coral',
      actionName: 'Attack',
    });
    state.command({
      type: 'label-select',
      actionName: 'Attack',
      groupName: 'Result',
      option: 'Ghost',
    });
  });
  expect(add).not.toHaveBeenCalled();
  expect(hook.result.current.viewProps.labelSelections).toEqual({});
  hook.rerender({
    codingTime: 20,
    documentEditable: true,
    documentRevision: 2,
  });
  act(() => hook.result.current.triggerAction('Coral', 'Attack'));
  expect(add).not.toHaveBeenCalled();
  hook.rerender({
    codingTime: 22,
    documentEditable: true,
    documentRevision: 2,
  });
  act(() => hook.result.current.triggerAction('Coral', 'Attack'));
  expect(add).toHaveBeenCalledTimes(1);
  expect(add.mock.calls[0][1]).toBe(20);
});

it.each([undefined, 'SHOW "Scoreboard"'])(
  'uses the current team name only for new recordings; anchor script: %s',
  (scriptSource) => {
    const add = vi.fn();
    const props = { codingTime: 10, documentEditable: true, documentRevision: 1 };
    const hook = renderHook(
      (input) =>
        useEnhancedCodePanelController({
          ...input,
          addTimelineData: add,
          teamNames: ['Coral'],
        }),
      { initialProps: props },
    );
    const frame = { x: 0, y: 0, width: 100, height: 32 };
    const changeAnchor = (name: string) =>
      act(() =>
        state.command({
          type: 'layout-updated',
          layout: {
            id: 'template',
            name: 'Template',
            canvasWidth: 420,
            canvasHeight: 320,
            buttons: [
              {
                ...frame,
                id: 'source',
                type: 'action',
                name,
                scriptIdentifier: 'reference',
                ...(scriptSource === undefined ? {} : { scriptSource }),
              },
              {
                ...frame,
                id: 'scripted',
                type: 'action',
                name: 'Fallback',
                scriptSource: 'RENAME #"reference" + " Scrum"',
              },
              {
                ...frame,
                id: 'unsupported',
                type: 'action',
                name: 'Unsupported',
                scriptSource: 'RENAME #"missing-id"',
              },
            ],
          },
        }),
      );
    const commandClick = (buttonId: string) =>
      act(() => state.command({ type: 'custom-button-click', buttonId }));
    changeAnchor('Initial');
    commandClick('unsupported');
    expect(hook.result.current.viewProps.isRecording).toBe(false);
    commandClick('scripted');
    expect(hook.result.current.viewProps.activeCanvasButtonIds).toEqual([
      'scripted',
    ]);
    changeAnchor('Updated');
    hook.rerender({ ...props, codingTime: 12 });
    commandClick('scripted');
    expect(add.mock.calls[0]?.[0]).toBe('Initial Scrum');
    hook.rerender({ ...props, codingTime: 20 });
    act(() => hook.result.current.triggerAction('Coral', 'Ignored', 'scripted'));
    hook.rerender({ ...props, codingTime: 22 });
    act(() => hook.result.current.triggerAction('Coral', 'Ignored', 'scripted'));
    expect(add.mock.calls.map(([name]) => name)).toEqual([
      'Initial Scrum',
      'Updated Scrum',
    ]);
  },
);

it('never tags through native buttons over detached window commands or direct hotkey dispatch', () => {
  const add = vi.fn();
  const hook = renderHook(() =>
    useEnhancedCodePanelController({
      codingTime: 10,
      documentEditable: true,
      documentRevision: 1,
      addTimelineData: add,
      teamNames: ['Coral'],
    }),
  );
  act(() =>
    state.command({
      type: 'layout-updated',
      layout: {
        id: 'native-copy',
        name: 'Template',
        canvasWidth: 420,
        canvasHeight: 320,
        buttons: [
          {
            x: 0,
            y: 0,
            width: 100,
            height: 32,
            id: 'source',
            type: 'native',
            name: 'Should not tag',
            hotkey: 'K',
            scriptSource: 'RENAME "Not a tag"',
          },
        ],
      },
    }),
  );
  act(() => {
    state.command({ type: 'custom-button-click', buttonId: 'source' });
    hook.result.current.triggerAction('Coral', 'Ignored', 'source');
  });
  expect(hook.result.current.viewProps.isRecording).toBe(false);
  expect(hook.result.current.viewProps.labelSelections).toEqual({});
  expect(add).not.toHaveBeenCalled();
});

it('resolves detached removal against the current mode, button and selected document', () => {
  const apply = vi.fn();
  const add = vi.fn();
  const hook = renderHook(
    ({ editable }) =>
      useEnhancedCodePanelController({
        codingTime: 1,
        documentEditable: editable,
        documentRevision: 1,
        addTimelineData: add,
        onApplyLabels: apply,
        selectedIds: ['scene'],
        teamNames: [],
      }),
    { initialProps: { editable: true } },
  );
  const frame = { x: 0, y: 0, width: 120, height: 36 };
  act(() =>
    state.command({
      type: 'layout-updated',
      layout: {
        id: 'cw',
        name: 'CW',
        canvasWidth: 300,
        canvasHeight: 180,
        buttons: [
          {
            ...frame,
            id: 'label',
            type: 'label',
            name: 'Group',
            labelValue: 'Won',
          },
          { ...frame, id: 'action', type: 'action', name: 'Scrum' },
          {
            ...frame,
            id: 'blocked',
            type: 'label',
            name: 'Group',
            labelValue: 'Won',
            scriptSource: 'RENAME #"missing"',
          },
        ],
      },
    }),
  );
  const remove = (buttonId: string) =>
    act(() => state.command({ type: 'remove-selected-label', buttonId }));
  remove('label');
  act(() => state.command({ type: 'set-mode', mode: 'label' }));
  remove('action');
  remove('blocked');
  remove('absent');
  expect(apply).not.toHaveBeenCalled();
  remove('label');
  expect(apply).toHaveBeenCalledExactlyOnceWith(
    ['scene'],
    [{ group: 'Group', name: 'Won' }],
    'remove',
  );
  hook.rerender({ editable: false });
  remove('label');
  expect(apply).toHaveBeenCalledTimes(1);
  expect(add).not.toHaveBeenCalled();
  expect(hook.result.current.viewProps.isRecording).toBe(false);
});

it('limits a native post-recording label to the same code window and loaded timeline', () => {
  const apply = vi.fn().mockReturnValue(true);
  const add = vi.fn().mockReturnValue('just-finished');
  const hook = renderHook(
    ({ revision }) =>
      useEnhancedCodePanelController({
        codingTime: 8,
        documentEditable: true,
        documentRevision: revision,
        addTimelineData: add,
        selectedIds: ['an-unrelated-selection'],
        onApplyLabels: apply,
        teamNames: [],
      }),
    { initialProps: { revision: 1 } },
  );
  const frame = { x: 0, y: 0, width: 80, height: 30 };
  const load = (id: string) =>
    act(() =>
      state.command({
        type: 'layout-updated',
        layout: {
          id,
          name: id,
          canvasWidth: 240,
          canvasHeight: 80,
          nativeDraft: {
            format: 'sportscode-edit-only-v1',
            offsetX: 0,
            offsetY: 0,
            fallbackRefs: [],
            links: [],
            omittedButtonFields: [],
            omittedWindowFields: [],
            omittedLinkFields: [],
            omittedScriptFields: [],
          },
          buttons: [
            {
              ...frame,
              id: 'scrum',
              type: 'native',
              name: 'Scrum',
              nativeOrigin: { ref: 1, kind: 0, role: 'code' },
            },
            {
              ...frame,
              id: 'won',
              type: 'native',
              name: 'Won',
              nativeOrigin: {
                ref: 2,
                kind: 1,
                role: 'label',
                secondaryName: 'Result',
              },
            },
          ],
        },
      }),
    );
  const click = (buttonId: string) =>
    act(() => state.command({ type: 'custom-button-click', buttonId }));
  load('A');
  act(() => state.command({ type: 'set-mode', mode: 'code' }));
  click('won');
  expect(apply).not.toHaveBeenCalled();
  click('scrum');
  click('scrum');
  click('won');
  expect(apply).toHaveBeenCalledExactlyOnceWith(
    ['just-finished'],
    [{ group: 'Result', name: 'Won' }],
  );
  load('B');
  click('won');
  expect(apply).toHaveBeenCalledTimes(1);
  load('A');
  click('won');
  expect(apply).toHaveBeenCalledTimes(1);
  click('scrum');
  click('scrum');
  hook.rerender({ revision: 2 });
  click('won');
  expect(apply).toHaveBeenCalledTimes(1);
  act(() => state.command({ type: 'set-mode', mode: 'label' }));
  click('won');
  expect(apply).toHaveBeenLastCalledWith(
    ['an-unrelated-selection'],
    [{ group: 'Result', name: 'Won' }],
    undefined,
  );
});

it('does not let an unknown native button stop an unrelated recording with the same name', () => {
  const add = vi.fn();
  const layoutChanged = vi.fn();
  const hook = renderHook(
    ({ time }) =>
      useEnhancedCodePanelController({
        codingTime: time,
        documentEditable: true,
        documentRevision: 1,
        addTimelineData: add,
        onRecordingLayoutChange: layoutChanged,
        teamNames: [],
      }),
    { initialProps: { time: 4 } },
  );
  const frame = { x: 0, y: 0, width: 80, height: 30, name: 'Phase' };
  act(() =>
    state.command({
      type: 'layout-updated',
      layout: {
        id: 'synthetic',
        name: 'Synthetic',
        canvasWidth: 200,
        canvasHeight: 80,
        nativeDraft: {
          format: 'sportscode-edit-only-v1',
          offsetX: 0,
          offsetY: 0,
          fallbackRefs: [],
          links: [],
          omittedButtonFields: [],
          omittedWindowFields: [],
          omittedLinkFields: [],
          omittedScriptFields: [],
        },
        buttons: [
          {
            ...frame,
            id: 'known',
            type: 'native',
            nativeOrigin: { ref: 1, kind: 0, role: 'code' },
          },
          {
            ...frame,
            x: 90,
            id: 'unknown',
            type: 'native',
            nativeOrigin: {
              ref: 2,
              kind: 999,
              role: 'unsupported',
              shortcut: {
                keys: 'c',
                unmodifiedKeys: 'c',
                keyCode: 8,
                modifierFlags: 0,
              },
            },
          },
        ],
      },
    }),
  );
  const documentId = layoutChanged.mock.calls.at(-1)?.[0].scope;
  expect(documentId).toBeDefined();
  act(() => state.command({ type: 'document-mode', documentId, mode: 'code' }));
  expect(layoutChanged.mock.calls.at(-1)?.[0].buttons).toEqual([
    expect.objectContaining({ id: 'known' }),
  ]);
  const click = (buttonId: string) =>
    act(() => state.command({ type: 'custom-button-click', documentId, buttonId }));
  click('known');
  hook.rerender({ time: 5 });
  click('unknown');
  act(() => hook.result.current.triggerAction('', 'Phase', 'unknown'));
  expect(add).not.toHaveBeenCalled();
  expect(hook.result.current.viewProps.activeCanvasButtonIds).toEqual(['known']);
  hook.rerender({ time: 7 });
  click('known');
  expect(add).toHaveBeenCalledTimes(1);
  expect(add.mock.calls[0].slice(0, 3)).toEqual(['Phase', 4, 7]);
});

it('never applies state-dependent native labels after same-turn Stop or via local shadow codes', () => {
  const apply = vi.fn().mockReturnValue(true);
  const add = vi.fn().mockReturnValue('just-finished');
  const hook = renderHook(
    ({ time }) =>
      useEnhancedCodePanelController({
        codingTime: time,
        documentEditable: true,
        documentRevision: 1,
        addTimelineData: add,
        onApplyLabels: apply,
        teamNames: [],
      }),
    { initialProps: { time: 10 } },
  );
  const frame = { x: 0, y: 0, width: 80, height: 30 };
  act(() =>
    state.command({
      type: 'layout-updated',
      layout: {
        id: 'file',
        name: 'file',
        canvasWidth: 250,
        canvasHeight: 100,
        nativeDraft: {
          format: 'sportscode-edit-only-v1',
          offsetX: 0,
          offsetY: 0,
          fallbackRefs: [],
          links: [],
          omittedButtonFields: [],
          omittedWindowFields: [],
          omittedScriptFields: [],
          omittedLinkFields: [],
        },
        buttons: [
          {
            ...frame,
            id: 'source',
            type: 'native',
            name: 'Scrum',
            scriptIdentifier: 'code',
            nativeOrigin: { ref: 1, kind: 0, role: 'code' },
          },
          {
            ...frame,
            id: 'local',
            type: 'action',
            name: 'Added',
            scriptIdentifier: 'added',
          },
          ...['code', 'added'].map((id, index) => ({
            ...frame,
            id: 'label-' + id,
            type: 'native' as const,
            name: 'Original',
            nativeOrigin: {
              ref: 2 + index,
              kind: 1,
              role: 'label' as const,
              secondaryName: 'Result',
            },
            scriptSource: 'if (button #"' + id + '" state = 1, RENAME "Won")',
          })),
        ],
      },
    }),
  );
  const click = (buttonId: string) =>
    state.command({ type: 'custom-button-click', buttonId });
  act(() => state.command({ type: 'set-mode', mode: 'code' }));
  act(() => click('source'));
  hook.rerender({ time: 12 });
  act(() => {
    click('source');
    click('label-code');
  });
  expect(add).toHaveBeenCalledTimes(1);
  expect(apply).not.toHaveBeenCalled();
  act(() => click('local'));
  act(() => click('label-added'));
  expect(
    hook.result.current.viewProps.labelSelections.Added?.Result,
  ).toBeUndefined();
  hook.rerender({ time: 14 });
  act(() => click('local'));
  expect(add).toHaveBeenCalledTimes(2);
  expect(add.mock.calls[0][6]).toBeUndefined();
  expect(add.mock.calls[1][6]).toBeUndefined();
  act(() => click('source'));
  act(() => click('label-code'));
  hook.rerender({ time: 16 });
  act(() => click('source'));
  expect(add.mock.calls[2][6]).toEqual([{ group: 'Result', name: 'Won' }]);
  expect(apply).not.toHaveBeenCalled();
});

it('rejects stale all-Code commands even across same-position restart, mode changes and document reload', () => {
  const add = vi.fn();
  const syncToWindow = vi.fn();
  vi.stubGlobal('electronAPI', { codingPanelWindow: { syncToWindow } });
  try {
    const hook = renderHook(
      ({ time, revision }) => useEnhancedCodePanelController({
        codingTime: time, documentRevision: revision, teamNames: [], addTimelineData: add,
      }),
      { initialProps: { time: 3, revision: 1 } },
    );
    act(() => state.command({ type: 'layout-updated', layout: {
      id: 'match', name: 'Match', canvasWidth: 300, canvasHeight: 60,
      buttons: ['Left', 'Right'].map((name, index) => ({
        id: name, type: 'action', name, x: index * 120, y: 0, width: 100, height: 32,
      })),
    } }));
    const snapshot = () => syncToWindow.mock.lastCall![0];
    const documentId = snapshot().codeWindowDocumentId;
    const start = (buttonId: string) => act(() =>
      state.command({ type: 'custom-button-click', documentId, buttonId }));
    const mode = (mode: 'code' | 'label' | 'edit' | 'report') => act(() =>
      state.command({ type: 'document-mode', documentId, mode }));
    const finish = (batch: string, action: 'close' | 'cancel', id = documentId) =>
      act(() => state.command({ type: 'finish-active-codes', batch, action, documentId: id }));
    mode('code');
    start('Left');
    const original = snapshot().activeCodeBatch;
    expect(original).toBeTruthy();
    finish(original, 'cancel', 'other fixture');
    expect(snapshot().isRecording).toBe(true);
    finish(original, 'cancel');
    expect(snapshot().isRecording).toBe(false);
    start('Left');
    expect(snapshot().activeCodeBatch).not.toBe(original);
    finish(original, 'cancel');
    const first = snapshot().activeCodeBatch;
    start('Right');
    finish(first, 'close');
    expect(Object.keys(snapshot().activeRecordings)).toEqual(['Left', 'Right']);
    const pair = snapshot().activeCodeBatch;
    for (const next of ['edit', 'report', 'label'] as const) {
      mode(next);
      expect(snapshot().activeCodeBatch).toBeUndefined();
      finish(pair, 'cancel');
      expect(snapshot().isRecording).toBe(true);
    }
    mode('code');
    hook.rerender({ time: 6, revision: 1 });
    finish(pair, 'close');
    expect(add).not.toHaveBeenCalled();
    const current = snapshot().activeCodeBatch;
    finish(current, 'close');
    finish(current, 'close');
    expect(add.mock.calls.map(call => call.slice(0, 3))).toEqual([['Left', 3, 6], ['Right', 3, 6]]);
    start('Right');
    const previous = snapshot().activeCodeBatch;
    hook.rerender({ time: 6, revision: 2 });
    start('Right');
    finish(previous, 'cancel');
    expect(snapshot().isRecording).toBe(true);
    finish(snapshot().activeCodeBatch, 'cancel');
    expect(snapshot().isRecording).toBe(false);
    expect(add).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('binds live notes to individual active instances across cancellation, fixed deadlines, rename and repeat', () => {
  const add = vi.fn();
  const syncToWindow = vi.fn();
  vi.stubGlobal('electronAPI', { codingPanelWindow: { syncToWindow } });
  try {
    const hook = renderHook(
      ({ time, revision }) => useEnhancedCodePanelController({
        codingTime: time, documentRevision: revision, teamNames: [], addTimelineData: add,
      }),
      { initialProps: { time: 3, revision: 1 } },
    );
    const layout = (left: string) => act(()=>state.command({type:'layout-updated',layout:{
      id:'match', name:'Match',canvasWidth:300,canvasHeight:60, buttons:[
        {id:'L', name:left, type:'action', x:0,y:0,width:80,height:32},
        {id:'R', name:'Right', type:'action', x:90,y:0,width:80,height:32,
          recordingMode:'single-click',lagTimeSeconds:3,extendOnRepeat:true},
      ],
    }}));
    layout('Left');
    const snapshot = () => syncToWindow.mock.lastCall![0];
    const documentId = snapshot().codeWindowDocumentId;
    const click = (buttonId:string) => act(()=>state.command({type:'custom-button-click',documentId,buttonId}));
    const batch = ():string => snapshot().activeCodeBatch;
    const write = (id:string,text:string,owner=documentId,generation=batch())=>act(()=>state.command({
      type:'set-live-note',documentId:owner,batch:generation,note:{id,text},
    }));
    act(()=>state.command({type:'document-mode',documentId,mode:'code'}));
    click('L');
    const first = snapshot().activeRecordings.Left.liveNote.id;
    write(first,'discard');
    act(()=>state.command({type:'finish-active-codes',documentId,batch:batch(),action:'cancel'}));
    click('L');
    const second = snapshot().activeRecordings.Left.liveNote.id;
    expect(second).not.toBe(first);
    write(first,'late');
    write(second,'other','wrong');
    expect(snapshot().activeRecordings.Left.liveNote.text).toBe('');
    click('R');
    const right = snapshot().activeRecordings.Right.liveNote.id;
    const old = batch();
    write(second,'訂正');
    write(second,'stale',documentId,old);
    write(right,'keep');
    layout('Renamed');
    hook.rerender({time:4,revision:1});
    click('R');
    expect(snapshot().activeRecordings.Right.liveNote).toEqual({id:right,text:'keep'});
    expect(add).not.toHaveBeenCalled();
    click('L');
    expect(add.mock.calls[0].slice(0,4)).toEqual(['Left',3,4,'訂正']);
    hook.rerender({time:8,revision:1});
    expect(add.mock.calls[1].slice(0,4)).toEqual(['Right',3,7,'keep']);
    click('R');
    write(right,'after deadline');
    expect(snapshot().activeRecordings.Right.liveNote.text).toBe('');
    const later = snapshot().activeRecordings.Right.liveNote.id;
    hook.rerender({time:8,revision:2});
    click('R');
    write(later,'old match');
    expect(snapshot().activeRecordings.Right.liveNote.text).toBe('');
    expect(add).toHaveBeenCalledTimes(2);
  } finally { vi.unstubAllGlobals(); }
});

it('applies a tracking ID once per open native interval, never to a local Code or a finished row', () => {
  const add = vi.fn();
  const onRecordingLayoutChange = vi.fn();
  const hook = renderHook(({ time }) => useEnhancedCodePanelController({
    onRecordingLayoutChange, codingTime: time, documentEditable: true, documentRevision: 1, addTimelineData: add, teamNames: [],
  }), { initialProps: { time: 1 } });
  const frame = { x: 0, y: 0, width: 80, height: 30 };
  const code = (ref: number, id: string, value?: string) => ({
    ...frame, type: 'native' as const, id, name: id, scriptIdentifier: id,
    nativeOrigin: { ref, kind: 0, role: 'code' as const },
    scriptSource: value && '$v = "' + value + '"\nIF (button #"' + id + '" STATE=1, ADD LABEL "Group":$v WITH ID "first")',
  });
  act(() => state.command({ type: 'layout-updated', layout: {
    id: 'file', name: 'file', canvasWidth: 360, canvasHeight: 100,
    nativeDraft: { format: 'sportscode-edit-only-v1', offsetX: 0, offsetY: 0, fallbackRefs: [],
      links: [], omittedButtonFields: [], omittedWindowFields: [], omittedScriptFields: [], omittedLinkFields: [] },
    buttons: [code(1, 'Row'), code(2, 'A', 'One'), code(3, 'B', 'Two'),
      { ...frame, type: 'action', id: 'local', name: 'Other' }],
  } }));
  const documentId: string = onRecordingLayoutChange.mock.lastCall![0].scope;
  const click = (buttonId: string) => act(() => state.command({ type: 'custom-button-click', documentId, buttonId }));
  const key = (id: string) => act(() => hook.result.current.triggerAction('', 'ignored', id));
  click('A');
  key('B');
  expect(hook.result.current.viewProps.isRecording).toBe(false);
  act(() => state.command({ type: 'document-mode', documentId, mode: 'code' }));
  click('local');
  key('Row');
  hook.rerender({ time: 2 });
  click('A');
  hook.rerender({ time: 3 });
  key('A');
  key('B');
  hook.rerender({ time: 4 });
  click('B');
  click('Row');
  key('local');
  key('Row');
  hook.rerender({ time: 5 });
  key('Row');
  const one = [{ group: 'Group', name: 'One' }];
  const two = [{ group: 'Group', name: 'Two' }];
  expect(add.mock.calls.map(c => [c[0], c[1], c[2], c[6]])).toEqual([
    ['A', 2, 3, one], ['B', 3, 4, two], ['Row', 1, 4, one],
    ['Other', 1, 4, undefined], ['Row', 4, 5, undefined],
  ]);
});

it('keeps automatic note tickets bound through expiry, concurrent closes, cancellation and replacement', () => {
  const add = vi.fn().mockReturnValueOnce('merged').mockReturnValueOnce('closed');
  const append = vi.fn((_id:string,_row:string,_text:string) => true);
  const syncToWindow = vi.fn();
  vi.stubGlobal('electronAPI', { codingPanelWindow: { syncToWindow } });
  try {
    const hook = renderHook(
      ({ time, revision }) => useEnhancedCodePanelController({
        codingTime: time, documentRevision: revision, teamNames: [],
        addTimelineData: add, bindRecordingNote: (id,row)=>text=>append(id,row,text),
      }),
      { initialProps: { time: 3, revision: 1 } },
    );
    const base = { x:0,y:0,width:80,height:32 };
    act(()=>state.command({type:'layout-updated',layout:{
      id:'match', name:'Match',canvasWidth:300,canvasHeight:60, buttons:[
        {...base,id:'L', name:'Left', type:'action',notePrompt:'activation',
          recordingMode:'single-click',lagTimeSeconds:3,extendOnRepeat:true},
        {...base,id:'R', x:90,name:'Right',type:'action',notePrompt:'deactivation'},
      ],
    }}));
    const snapshot = () => syncToWindow.mock.lastCall![0];
    const documentId = snapshot().codeWindowDocumentId;
    const click = (buttonId:string) => act(()=>state.command({type:'custom-button-click',documentId,buttonId}));
    const reply = (id:string,text:string,owner=documentId) => act(()=>state.command({
      type:'answer-code-note',documentId:owner,note:{id,text},
    }));
    act(()=>state.command({type:'document-mode',documentId,mode:'code'}));
    click('L');
    const first = snapshot().codeNoteRequest;
    expect(first).toMatchObject({name:'Left',when:'activation'});
    click('R');
    hook.rerender({time:4,revision:1});
    click('L');
    expect(snapshot().codeNoteRequest).toEqual(first);
    hook.rerender({time:8,revision:1});
    expect(add.mock.calls[0].slice(0,4)).toEqual(['Left',3,7,'']);
    click('R');
    expect(snapshot().codeNoteRequest).toEqual(first);
    reply(first.id,'wrong','other');
    expect(append).not.toHaveBeenCalled();
    reply(first.id,'fixed');
    reply(first.id,'twice');
    const second = snapshot().codeNoteRequest;
    expect(second).toMatchObject({name:'Right',when:'deactivation'});
    reply(second.id,'linked');
    expect(append.mock.calls).toEqual([['merged','Left','fixed'],['closed','Right','linked']]);
    expect(snapshot().codeNoteRequest).toBeUndefined();
    click('L');
    click('R');
    const canceled=snapshot().codeNoteRequest.id;
    act(()=>state.command({type:'finish-active-codes',documentId,batch:snapshot().activeCodeBatch,action:'cancel'}));
    expect(snapshot().codeNoteRequest).toBeUndefined();
    click('L');
    reply(canceled,'stale');
    expect(snapshot().activeRecordings.Left.liveNote.text).toBe('');
    reply(snapshot().codeNoteRequest.id,'retained');
    expect(snapshot().activeRecordings.Left.liveNote.text).toBe('retained');
    hook.rerender({time:9,revision:2});
    expect(add).toHaveBeenCalledTimes(2);
  } finally { vi.unstubAllGlobals(); }
});

it('populates on mode entry, respects per-session protections through expiry and prevents last-label fallback', () => {
  const add = vi.fn(() => 'saved');
  const apply = vi.fn();
  const populate = vi.fn();
  const syncToWindow = vi.fn();
  vi.stubGlobal('electronAPI', { codingPanelWindow: { syncToWindow } });
  try {
    const hook = renderHook(
      ({ time, revision }) =>
        useEnhancedCodePanelController({
          codingTime: time,
          documentRevision: revision,
          teamNames: [],
          addTimelineData: add,
          onApplyLabels: apply,
          populateCodeRows: populate,
        }),
      { initialProps: { time: 3, revision: 1 } },
    );
    act(() =>
      state.command({
        type: 'layout-updated',
        layout: {
          id: 'flags',
          name: 'Controls',
          canvasWidth: 320,
          canvasHeight: 140,
          nativeDraft: {
            format: 'sportscode-edit-only-v1',
            offsetX: 0, offsetY: 0, fallbackRefs: [],
            links: [],
            omittedLinkFields: [],
            omittedScriptFields: [],
            omittedButtonFields: [],
            omittedWindowFields: [],
          },
          buttons: ['Timed', 'Label'].map((name, i) => ({
            id: name,
            name,
            type: 'native',
            x: i * 100,
            y: 0,
            width: 80,
            height: 40,
            nativeOrigin: {
              ref: i + 1,
              role: i ? 'label' : 'code',
              kind: i,
              blockLabels: true,
              blockDeactivateAll: true,
              populateTimeline: true,
              secondaryName: i ? 'Side' : '',
              sourceTiming: {
                lagEnabled: !i,
                lagSeconds: 1,
                lagReactive: false,
                customLeadEnabled: true,
                customLeadSeconds: 0,
              },
            },
          })),
        },
      }),
    );
    const snapshot = () => syncToWindow.mock.lastCall![0];
    const documentId = snapshot().codeWindowDocumentId;
    const mode = (mode: 'edit' | 'code') =>
      act(() => state.command({ type: 'document-mode', documentId, mode }));
    const click = (buttonId: string) =>
      act(() =>
        state.command({ type: 'custom-button-click', buttonId, documentId }),
      );
    expect(populate).not.toHaveBeenCalled();
    act(() => state.command({type:'request-sync'}));
    mode('code');
    expect(populate).toHaveBeenCalledWith(['Timed']);
    click('Timed');
    click('Label');
    act(() =>
      state.command({
        type: 'finish-active-codes',
        documentId,
        batch: snapshot().activeCodeBatch,
        action: 'close',
      }),
    );
    expect(snapshot().isRecording).toBe(true);
    hook.rerender({ time: 4.25, revision: 1 });
    expect(snapshot().isRecording).toBe(false);
    expect(add).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0].slice(0, 3)).toEqual(['Timed', 3, 4]);
    expect(add.mock.calls[0].at(6)).toBeUndefined();
    click('Label');
    expect(apply).not.toHaveBeenCalled();
    expect(populate).toHaveBeenCalledTimes(1);
    mode('edit');
    mode('code');
    expect(populate).toHaveBeenCalledTimes(2);
    act(() => state.command({ type: 'end-label-navigation' }));
    hook.rerender({ time: 5, revision: 2 });
    expect(populate).toHaveBeenCalledTimes(2);
    act(() => state.command({ type: 'request-sync' }));
    expect(populate).toHaveBeenCalledTimes(3);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('refuses stale or missing floating switch presses after the recording selection changes', () => {
  const syncToWindow = vi.fn();
  vi.stubGlobal('electronAPI', { codingPanelWindow: { syncToWindow } });
  try {
    renderHook(() => useEnhancedCodePanelController({
      codingTime: 3, documentRevision: 1, teamNames: [], addTimelineData: vi.fn(),
    }));
    act(() => state.command({ type: 'layout-updated', layout: documentLayout() }));
    const snapshot = () => syncToWindow.mock.lastCall![0];
    const documentId = snapshot().codeWindowDocumentId;
    const press = (buttonId: string, switchBatch?: string) => act(() =>
      state.command({ type: 'custom-button-click', documentId, buttonId, switchBatch }));
    act(() => state.command({ type: 'document-mode', documentId, mode: 'code' }));
    press('one');
    press('R', snapshot().activeCodeBatch);
    const first = snapshot().activeCodeBatch;
    expect(snapshot().activeCanvasButtonIds).toContain('R');
    press('B', first);
    expect(snapshot().activeCanvasButtonIds).toContain('B');
    press('K', first);
    press('K');
    expect(snapshot().activeCanvasButtonIds).not.toContain('K');
    press('K', snapshot().activeCodeBatch);
    expect(snapshot().activeCanvasButtonIds).toContain('K');
    expect(snapshot().activeRecordings.One.trackedLabels.map((l: { name: string }) => l.name))
      .toEqual(['Red value', 'Blue value', 'Circle value']);
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each(['compound', 'periodFilter','compoundDelay'])('rejects a stale floating press after a native transition in %s',async(file)=>{
  const dir=mkdtempSync(join(tmpdir(),'writer-snapshot-'));
  const syncToWindow=vi.fn();
  let open:()=>void=()=>{};
  try {
    execFileSync(process.platform==='win32'?'python':'python3',['-B','scripts/tests/synthetic-links.py',dir]);
    const codeWindow=makeNativeDraft(readFileSync(join(dir,file)),'Synthetic');
    vi.stubGlobal('electronAPI',{
      codingPanelWindow:{syncToWindow},
      codeWindow:{loadFile:async()=>({filePath:'Synthetic.stcw',codeWindow,verifiedFamily:true})},
      onOpenCodeWindowFile:(cb:()=>void)=>{open=cb;return ()=>{};},
    });
    const add=vi.fn();
    const hook=renderHook((codingTime:number)=>useEnhancedCodePanelController({
      codingTime,documentRevision:1, teamNames:[],addTimelineData:add,
    }),{initialProps:8});
    await act(async()=>{open();});
    const snapshot=()=>syncToWindow.mock.lastCall![0];
    const documentId=snapshot().codeWindowDocumentId;
    act(()=>state.command({type:'document-mode',documentId,mode:'code'}));
    const click=(index:number,switchBatch?:string)=>act(()=>state.command({
      type:'custom-button-click',documentId,buttonId:codeWindow.layout.buttons[index].id,switchBatch,linkedInputBatch:snapshot().linkedInputBatch,
    }));
    if(file==='compoundDelay') {
      click(0);
      hook.rerender(9);
      click(3,snapshot().activeCodeBatch);
      expect(snapshot().activeRecordings.Timed).toBeTruthy();
      hook.rerender(10);
      click(2,snapshot().activeCodeBatch);
      expect(snapshot().activeRecordings.Timed).toBeUndefined();
      // A second press in the same clock segment cannot bypass the delay.
      click(3,snapshot().activeCodeBatch);
      expect(snapshot().activeRecordings.Timed).toBeUndefined();
      const old = snapshot();
      act(()=>{window.dispatchEvent(new Event('video-seek-start'));});
      hook.rerender(8.5);
      act(()=>state.command({type:'custom-button-click',documentId,
        buttonId:codeWindow.layout.buttons[3].id,switchBatch:old.activeCodeBatch,
        linkedInputBatch:old.linkedInputBatch}));
      expect(snapshot().activeRecordings.Timed).toBeUndefined();
      click(3,snapshot().activeCodeBatch);
      expect(snapshot().activeRecordings.Timed).toBeTruthy();
      expect(add).toHaveBeenCalledTimes(1);
      return;
    }
    if(file==='periodFilter'){
      expect(snapshot().observerReady).toBe(true);
      const index=codeWindow.layout.buttons.findIndex(b=>b.scriptIdentifier==='p1');
      const id=codeWindow.layout.buttons[index].id;
      click(index);
      expect(snapshot().activeCanvasButtonIds).toContain(id);
      click(index);
      click(0);
      const earlier=snapshot().activeCodeBatch;
      expect(earlier).toBeTruthy();
      hook.rerender(12);
      click(1);
      const current=snapshot().activeCodeBatch;
      expect(current).not.toEqual(earlier);
      click(index,earlier);
      expect(snapshot().activeCanvasButtonIds).not.toContain(id);
      click(index,current);
      expect(snapshot().activeCanvasButtonIds).toContain(id);
      return;
    }
    expect(snapshot().inferredNativeLinks).toBe(true);
    click(0);
    const first=snapshot().activeCodeBatch;
    expect(first).toBeTruthy();
    hook.rerender(12);
    click(2,first);
    const next=snapshot().activeCodeBatch;
    expect(next).toBeTruthy();
    expect(next).not.toEqual(first);
    expect(snapshot().labelSelections.B).toEqual({Destination:'B'});
    click(3,first);
    expect(snapshot().labelSelections.B).toEqual({Destination:'B'});
    click(3,next);
    expect(snapshot().labelSelections.B).toEqual({Destination:'B',Origin:'Fallback'});
  } finally {
    vi.unstubAllGlobals();
    rmSync(dir,{recursive:true,force:true});
  }
});

it.each(['periodPair','ownGroup','phases','sideSelection'])('closes the old exclusive row before observing the new Code and the selected period in %s', async (fixture) => {
  const own=(n:number)=>fixture==='ownGroup'?['Unit '+n]:[];
  const dir = mkdtempSync(join(tmpdir(), 'exclusive-period-'));
  const syncToWindow = vi.fn();
  let open: () => void = () => {};
  try {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3',
      ['-B', 'scripts/tests/synthetic-links.py', dir]);
    const codeWindow = makeNativeDraft(readFileSync(join(dir, fixture)), 'Synthetic');
    vi.stubGlobal('electronAPI', {
      codingPanelWindow: { syncToWindow },
      codeWindow: { loadFile: async () => ({filePath:'Pair.stcw', codeWindow, verifiedFamily:true}) },
      onOpenCodeWindowFile: (cb:()=>void) => { open=cb; return ()=>{}; },
    });
    const add = vi.fn();
    const hook = renderHook((codingTime:number) => useEnhancedCodePanelController({
      codingTime, documentRevision:1, teamNames:[], addTimelineData:add,
    }), {initialProps:8});
    await act(async () => {open();});
    const snapshot = () => syncToWindow.mock.lastCall![0];
    const documentId = snapshot().codeWindowDocumentId;
    const click = (key:string, switchBatch = snapshot().activeCodeBatch) => act(() =>
      state.command({type:'custom-button-click',documentId,switchBatch,linkedInputBatch:snapshot().linkedInputBatch,
        buttonId:codeWindow.layout.buttons.find(b=>b.scriptIdentifier===key)!.id}));
    const names = (key:string) => snapshot().activeRecordings[key].trackedLabels.map(
      (label:{name:string})=>label.name).sort();
    expect(snapshot().observerReady).toBe(true);
    if (fixture==='sideSelection') {
      click('source');
      const stale=snapshot().activeCodeBatch;
      click('side');
      expect(snapshot().labelSelections.A.A).toBe('Entry');
      // Both presses originated in the same floating-window snapshot.
      click('mirror',stale);
      expect(snapshot().labelSelections.A.Original).toBe('A');
      expect(snapshot().activeCodeBatch).toBe(stale);
      hook.rerender(12);
      click('second');
      click('side',stale);
      expect(snapshot().labelSelections.B?.B).toBeUndefined();
      click('side');
      click('mirror');
      hook.rerender(15);
      click('second');
      expect(add.mock.calls[0][6]).toContainEqual({group:'A',name:'Entry'});
      expect(add.mock.calls[1][6]).toEqual(expect.arrayContaining([
        {group:'B',name:'Exit'}, {group:'Original',name:'A'},
      ]));
      return;
    }
    // The first press from the detached panel was queued while idle.
    // The owner changed the period or sought before the press arrived.
    const delayed = () => {
      const linkedInputBatch = snapshot().linkedInputBatch;
      return () => act(() => state.command({type:'custom-button-click',documentId,linkedInputBatch,
        buttonId:codeWindow.layout.buttons[0].id}));
    };
    const beforeSeek = delayed();
    act(() => { window.dispatchEvent(new Event('video-seek-start')); beforeSeek(); });
    expect(snapshot().activeCanvasButtonIds).not.toContain(codeWindow.layout.buttons[0].id);
    const beforeSwitch = delayed();
    click('p1');
    beforeSwitch();
    expect(snapshot().activeCanvasButtonIds).not.toContain(codeWindow.layout.buttons[0].id);
    click('source');
    expect(names('A')).toEqual(['Early','Match',...own(0),'Yes']);
    const stale=snapshot().activeCodeBatch;
    if(fixture==='phases') click('picked');
    hook.rerender(12);
    click('second');
    expect(add.mock.calls[0].slice(0,3)).toEqual(['A',8,12]);
    expect(snapshot().activeRecordings.A).toBeUndefined();
    expect(names('B')).toEqual(['Early','Other B',...own(1)]);
    if (fixture==='phases') {
      expect(add.mock.calls[0][6]).toContainEqual({group:'Opening',name:'Win'});
      click('picked',stale);
      expect(snapshot().labelSelections.B?.Opening).toBeUndefined();
      click('p2');
      click('picked');
      expect(snapshot().labelSelections.B?.Opening).toBeUndefined();
      expect(snapshot().labelSelections.B?.Closing).toBeUndefined();
      click('p1');
      click('picked');
      expect(snapshot().labelSelections.B?.Closing).toBe('Loss');
      hook.rerender(14);
      click('source');
      expect(add.mock.calls[1][6]).toContainEqual({group:'Closing',name:'Loss'});
      expect(add.mock.calls[1][6]).not.toContainEqual({group:'Opening',name:'Win'});
      return;
    }
    click('source',stale);
    expect(names('B')).toEqual(['Early','Other B',...own(1)]);
    hook.rerender(14);
    click('source');
    expect(names('A')).toEqual(['Early','Match',...own(0),'Yes']);
    expect(add.mock.calls[1].slice(0,3)).toEqual(['B',12,14]);
    expect(add.mock.calls).toHaveLength(2);
    for (const [index, call] of add.mock.calls.entries()) {
      const labels = call[6] as {group:string;name:string}[];
      expect(labels.filter(label=>label.group==='Participant').map(label=>label.name)).toEqual(own(index));
      expect(labels.filter(label=>label.group==='Stage')).toEqual([{group:'Stage',name:'Early'}]);
    }
  } finally {
    vi.unstubAllGlobals();
    rmSync(dir,{recursive:true,force:true});
  }
});

it('rechecks the latest event before a detached native SHOW and never dispatches it as a recording', async () => {
  const dir = mkdtempSync(join(tmpdir(),'movie-event-'));
  const syncToWindow = vi.fn();
  let open:()=>void=()=>{};
  try {
    execFileSync(process.platform==='win32'?'python':'python3',['-B','scripts/tests/synthetic-links.py',dir]);
    const codeWindow = makeNativeDraft(readFileSync(join(dir,'ranges')),'Synthetic');
    vi.stubGlobal('electronAPI',{
      codingPanelWindow:{syncToWindow},
      codeWindow:{loadFile:async()=>({filePath:'Synthetic.stcw',codeWindow,verifiedFamily:true})},
      onOpenCodeWindowFile:(cb:()=>void)=>{open=cb;return ()=>{};},
    });
    const add = vi.fn();
    const onMovie = vi.fn(()=>true);
    const gate = {id:'anchor',actionName:'Gate',startTime:1,endTime:2,labels:[{name:'Switch'}],memo:''};
    const play = {id:'scene',actionName:'A',startTime:2.1,endTime:2.15,labels:[{name:'Go'}],memo:''};
    const hook = renderHook((timeline:typeof gate[])=>useEnhancedCodePanelController({
      codingTime:8, documentEditable:true, documentRevision:1, teamNames:[], timeline,
      addTimelineData:add, onMovie,
    }),{initialProps:[play,gate]});
    await act(async()=>{open();});
    const documentId = syncToWindow.mock.lastCall![0].codeWindowDocumentId;
    const action=(key:string)=>codeWindow.layout.buttons.find(b=>b.scriptIdentifier===key)!.id;
    const buttonId = action('after');
    act(()=>state.command({type:'document-mode',documentId,mode:'code'}));
    const click=()=>act(()=>state.command({type:'custom-button-click',documentId,linkedInputBatch:syncToWindow.mock.lastCall![0].linkedInputBatch,buttonId}));
    click();
    expect(onMovie).toHaveBeenCalledWith([play]);
    const duration=()=>act(()=>state.command({type:'custom-button-click',documentId,linkedInputBatch:syncToWindow.mock.lastCall![0].linkedInputBatch,buttonId:action('durationFilm')}));
    duration();
    expect(onMovie).toHaveBeenCalledTimes(2);
    expect(onMovie.mock.lastCall).toEqual([[play]]);
    onMovie.mockClear();
    hook.rerender([play,gate,{...play,id:'again',startTime:4,endTime:4}]);
    duration();
    hook.rerender([play,gate,{...gate,id:'same'}]);
    click();
    hook.rerender([play,gate,{...gate,id:'later',startTime:4,endTime:5}]);
    click();
    expect(onMovie).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    rmSync(dir,{recursive:true,force:true});
  }
});

it('applies an authored code’s row entry, last-down label restriction and close-all exemption through the panel',()=>{
  const syncToWindow=vi.fn(), populate=vi.fn(),add=vi.fn((..._args: unknown[])=> 'saved');
  vi.stubGlobal('electronAPI',{codingPanelWindow:{syncToWindow}});
  try {
    const hook=renderHook(({time})=>useEnhancedCodePanelController({
      codingTime:time,documentRevision:1,teamNames:[],addTimelineData:add,populateCodeRows:populate,
    }),{initialProps:{time:2}});
    const code={type:'action' as const,x:0,y:0,width:70,height:32,team:'shared' as const};
    act(()=>state.command({type:'layout-updated',layout:{
      id:'local',name:'Local',canvasWidth:300,canvasHeight:100,buttons:[
        {...code,id:'a',name:'First',workingBehavior:{labels:'last',populate:true,protect:true}},
        {...code,id:'b',name:'Second',x:80},
        {...code,id:'tag',type:'label',x:160,name:'Zone',labelValue:'Near'},
      ],
    }}));
    act(()=>state.command({type:'request-sync'}));
    const snapshot=()=>syncToWindow.mock.lastCall![0];
    const documentId=snapshot().codeWindowDocumentId;
    const press=(buttonId:string)=>act(()=>state.command({type:'custom-button-click',documentId,buttonId}));
    act(()=>state.command({type:'document-mode',documentId,mode:'code'}));
    expect(populate).toHaveBeenCalledWith(['First']);
    press('a');hook.rerender({time:3});press('b');press('tag');
    hook.rerender({time:4});
    act(()=>state.command({type:'finish-active-codes',action:'close',batch:snapshot().activeCodeBatch,documentId}));
    expect(add).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0][0]).toBe('Second');
    expect(add.mock.calls[0][6]).toEqual([{group:'Zone',name:'Near'}]);
    press('a');
    expect(add.mock.calls[1][0]).toBe('First');
    expect(add.mock.calls[1][6]).toBeUndefined();
    expect(populate).toHaveBeenCalledTimes(1);
  }finally{vi.unstubAllGlobals()}
});

it.each([undefined, ''])('rejects an in-flight delayed origin and schedules a fresh press (source %s)', (script) => {
  const syncToWindow = vi.fn();
  const write = vi.fn();
  vi.stubGlobal('electronAPI', { codingPanelWindow: { syncToWindow } });
  try {
    const view = renderHook((time: number) => useEnhancedCodePanelController({
      codingTime: time, documentRevision: 1, teamNames: [], addTimelineData: write,
    }), { initialProps: 1 });
    const layout = {
      id:'timer', name:'Timer', canvasWidth:400, canvasHeight:60,
      buttons: ['start','receiver'].map((id, i) => ({
        id, scriptIdentifier:id, type:'action' as const, name:id,
        x:i*120, y:0, width:100,height:32,
        scriptSource:i ? 'IF (BUTTON #"start" STATE=1, PUSH BUTTON DOWN WITH DELAY 2)' : script,
      })),
    };
    const stateAt = () => syncToWindow.mock.lastCall![0];
    act(() => state.command({type:'layout-updated',layout}));
    const documentId = stateAt().codeWindowDocumentId;
    act(() => state.command({type:'document-mode',documentId,mode:'code'}));
    const send = (linkedInputBatch: string) => act(() => state.command({
      type:'custom-button-click',documentId,buttonId:'start',linkedInputBatch,
    }));
    const old = stateAt().linkedInputBatch;
    expect(old).toBeTruthy();
    act(() => { window.dispatchEvent(new Event('video-seek-start')); });
    view.rerender(8);
    expect(stateAt().linkedInputBatch).not.toBe(old);
    send(old);
    expect(stateAt().isRecording).toBe(false);
    view.rerender(11);
    expect(stateAt().isRecording).toBe(false);
    expect(stateAt().linkedInputBatch).toBeTruthy();
    send(stateAt().linkedInputBatch);
    expect(stateAt().activeCanvasButtonIds).toEqual(['start']);
    view.rerender(12);
    expect(stateAt().activeCanvasButtonIds).toEqual(['start']);
    view.rerender(14);
    expect(stateAt().activeCanvasButtonIds).toContain('receiver');
    act(() => state.command({type:'finish-active-codes',documentId,batch:stateAt().activeCodeBatch,action:'close'}));
    expect(write.mock.calls.map(c=>c.slice(0,3))).toEqual([['start',11,14],['receiver',13,14]]);
  } finally { vi.unstubAllGlobals(); }
});
