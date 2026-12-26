// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveNoteAction } from './LiveNoteAction';
import type { CodingPanelWindowSyncPayload } from '../../../types/ipc/codingPanelWindow';

const send = vi.hoisted(() => vi.fn());
vi.mock('../components/Controls/gateways/codingPanelWindowGateway', () => ({
  sendCodingPanelWindowCommand: send,
}));
beforeEach(() => {
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  send.mockClear();
  vi.restoreAllMocks();
});
const recording = {
  startTime: 3,
  liveNote: { id: crypto.randomUUID(), text: '' },
};
const payload: CodingPanelWindowSyncPayload = {
  activeCodeBatch: crypto.randomUUID(),
  codeWindowDocumentId: 'match',
  documentEditable: true,
  activeMode: 'code',
  isRecording: true,
  activeRecordings: { Left: recording },
  activeLabelButtons: {},
  primaryAction: 'Left',
  activeActions: [],
  labelSelections: {},
  customLayout: null,
  selectedTimelineLabels: [],
  statusMessage: null,
  hotkeys: [],
  teamNames: [],
};
const action = (props: Partial<CodingPanelWindowSyncPayload> = {}) => (
  <LiveNoteAction
    payload={{ ...payload, ...props }}
    surface={{ current: null }}
  />
);
const invoke = (
  extra: KeyboardEventInit = {},
  target: Element = document.body,
) =>
  fireEvent.keyDown(target, {
    key: '=',
    code: 'Equal',
    ctrlKey: true,
    ...extra,
  });
const icon = () => screen.getByRole('button', { name: '記録中のメモ' });

it('reserves the shortcut only on an active Code surface and yields to assigned keys, editors and IME', () => {
  const view = render(action());
  for (const change of [
    { key: '+' },
    { code: 'NumpadEqual' },
    { shiftKey: true },
    { isComposing: true },
    { keyCode: 229 },
    { repeat: true },
    { ctrlKey: false },
  ]) {
    expect(invoke(change)).toBe(true);
  }
  const field = document.createElement('input');
  view.container.append(field);
  expect(invoke({}, field)).toBe(true);
  vi.mocked(document.hasFocus).mockReturnValueOnce(false);
  expect(invoke()).toBe(true);
  for (const props of [
    { documentEditable: false },
    { activeMode: 'label' as const },
    { activeCodeBatch: undefined },
  ]) {
    view.rerender(action(props));
    expect(invoke()).toBe(true);
    expect(screen.queryByRole('button')).toBeNull();
  }
  view.rerender(
    action({ hotkeys: [{ id: 'player', key: 'Ctrl+=', label: 'player' }] }),
  );
  expect(invoke()).toBe(true);
  for (const key of [
    { hotkey: 'Control+=' },
    {
      copiedShortcutEvent: {
        keys: '=',
        unmodifiedKeys: '=',
        modifierFlags: 262144,
        keyCode: 24,
      },
    },
    {
      copiedShortcutEvent: {
        keys: '?',
        unmodifiedKeys: '=',
        modifierFlags: 262144,
        keyCode: 24,
      },
    },
  ]) {
    view.rerender(
      action({
        customLayout: {
          id: 'layout',
          name: 'Test',
          canvasWidth: 180,
          canvasHeight: 50,
          buttons: [
            {
              id: 'a',
              name: 'First',
              type: 'action',
              width: 90,
              height: 32,
              x: 0,
              y: 0,
              ...key,
            },
          ],
        },
      }),
    );
    expect(invoke()).toBe(true);
  }
  fireEvent.click(icon());
  expect(screen.getByRole('textbox')).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
});

it('keeps composition confirmation separate from applying a note and waits for the owning activation', () => {
  const view = render(action());
  expect(invoke()).toBe(false);
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: '変換 中' } });
  fireEvent.compositionStart(input);
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(send).not.toHaveBeenCalled();
  fireEvent.compositionEnd(input);
  for (const change of [
    { isComposing: true },
    { keyCode: 229 },
    { repeat: true },
    { shiftKey: true },
  ])
    fireEvent.keyDown(input, { key: 'Enter', ...change });
  expect(send).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'Enter' });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(send).toHaveBeenCalledExactlyOnceWith({
    type: 'set-live-note',
    batch: payload.activeCodeBatch,
    documentId: 'match',
    note: { id: recording.liveNote.id, text: '変換 中' },
  });
  view.rerender(
    action({
      activeCodeBatch: crypto.randomUUID(),
      activeRecordings: {
        Left: {
          ...recording,
          liveNote: { id: recording.liveNote.id, text: '変換 中' },
        },
      },
    }),
  );
  expect(screen.queryByRole('textbox')).toBeNull();
});

it('requires an explicit target and never retargets an expired note by name', () => {
  const right = {
    startTime: 3,
    liveNote: { id: crypto.randomUUID(), text: 'Previous' },
  };
  const view = render(
    action({ activeRecordings: { Left: recording, Right: right } }),
  );
  fireEvent.click(icon());
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.click(screen.getByText('Right'));
  const input = screen.getByRole('textbox');
  expect((input as HTMLInputElement).value).toBe('Previous');
  fireEvent.change(input, { target: { value: 'draft' } });
  view.rerender(action({ activeRecordings: { Right: recording } }));
  expect(screen.getByText(/反映されません/)).toBeTruthy();
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(send).not.toHaveBeenCalled();
});

it('commits once after composition, and Escape skips only the next automatic note', () => {
  const request = {id:crypto.randomUUID(),when:'deactivation' as const,name:'Another'};
  const view = render(action({codeNoteRequest:request,isRecording:false,activeRecordings:{}}));
  const input = screen.getByRole('textbox');
  fireEvent.compositionStart(input);
  fireEvent.change(input,{target:{value:'確認中'}});
  fireEvent.keyDown(input,{key:'Enter'});
  fireEvent.keyDown(input,{key:'Escape'});
  fireEvent.compositionEnd(input);
  fireEvent.keyDown(input,{key:'Enter',keyCode:229});
  fireEvent.keyDown(input,{key:'Enter',repeat:true});
  expect(send).not.toHaveBeenCalled();
  fireEvent.keyDown(input,{key:'Enter'});
  fireEvent.keyDown(input,{key:'Enter'});
  expect(send.mock.calls).toEqual([[{type:'answer-code-note',documentId:'match',note:{id:request.id,text:'確認中'}}]]);
  const next = {...request,id:crypto.randomUUID()};
  view.rerender(action({codeNoteRequest:next}));
  fireEvent.keyDown(screen.getByRole('textbox'),{key:'Escape',repeat:true});
  expect(send).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(screen.getByRole('textbox'),{key:'Escape'});
  expect(send).toHaveBeenLastCalledWith({type:'answer-code-note',documentId:'match',note:{id:next.id,text:''}});
});
