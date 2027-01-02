// @vitest-environment jsdom
import archives from '../../../../../electron/src/testing/timer-controls.synthetic.json';
import { makeNativeDraft } from '../../../../../electron/src/sportscodeWindow/nativeDraft';
import { createRef } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CodingPanelRuntime } from './CodingPanelRuntime';
import type { EnhancedCodePanelHandle } from './EnhancedCodePanel.types';
import type { CaptureSnapshot } from '../../../../types/liveCapture';
import type { CodeWindowLayout } from '../../../../types/settings/coreTypes';
import {
  isCodingPanelWindowCommand,
  isCodingPanelWindowSyncPayload,
  type CodingPanelWindowCommand,
  type CodingPanelWindowSyncPayload,
  type WriterInput,
} from '../../../../types/ipc/codingPanelWindow';
const preset: never[] = [];
vi.mock('../../../../contexts/ActionPresetContext', () => ({
  useActionPreset: () => ({ activeActions: preset }),
}));
vi.mock('../../../../hooks/useSettings', () => ({
  useSettings: () => ({ settings: {} }),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const layout: CodeWindowLayout = {
  id: 'same',
  name: 'First',
  canvasWidth: 400,
  canvasHeight: 400,
  buttons: [
    {
      type: 'action',
      id: 'match',
      name: 'Row',
      hotkey: 'k',
      x: 0,
      y: 0,
      width: 100,
      height: 50,
    },
    {
      type: 'toggle',
      id: 'phase',
      name: 'Phase',
      hotkey: 'g',
      x: 0,
      y: 55,
      width: 100,
      height: 50,
    },
    {
      type: 'label',
      id: 'label',
      name: 'Part',
      labelValue: 'first',
      x: 0,
      y: 110,
      width: 100,
      height: 50,
    },
  ],
};
const file = {
  filePath: '/fixture/other.stcw',
  codeWindow: {
    version: 6,
    layout: {
      ...layout,
      name: 'Second',
      buttons: layout.buttons.map((b) =>
        b.type === 'label' ? { ...b, labelValue: 'second' } : b,
      ),
    },
  },
};
async function setup(
  native?: 'baseline' | 'codes',
  recordingTargets?: import('../../app/hooks/useRecordingTargets').RecordingTargets,
) {
  let send: (command: CodingPanelWindowCommand) => void = () => {
    throw Error('no session');
  };
  let current!: CodingPanelWindowSyncPayload;
  let secondary!: CodingPanelWindowSyncPayload;
  const sent: CodingPanelWindowSyncPayload[] = [];
  const views = new Map<string, CodingPanelWindowSyncPayload>();
  const onCommand = vi.fn((handler: typeof send) => {
    send = handler;
  });
  const write = vi.fn((..._args: unknown[]) => 'saved');
  const session: CaptureSnapshot = {
    id: 'take',
    name: 'Synthetic',
    packagePath: '/test.stpkg',
    phase: 'recording',
    elapsedSeconds: 41,
    availableEndSeconds: 40,
    mediaAngles: [],
    inputs: [
      {
        id: 'one',
        name: 'Input',
        kind: 'device',
        phase: 'recording',
        recordedSeconds: 40,
        segmentCount: 20,
      },
    ],
  };
  const getState = vi.fn(async () => ({ ...session }));
  const loaded = native
    ? {
        filePath: '/native-working.stcw',
        nativeSource: true,
        codeWindow: makeNativeDraft(
          Buffer.from(archives[native], 'base64'),
          'Synthetic',
        ),
      }
    : file;
  const loadFile = vi.fn(async () => loaded);
  const saveFile = vi.fn(
    async (..._args: unknown[]): Promise<string | null> => '/fixture/New.stcw',
  );
  let menu = () => {};

  const invalid: unknown[] = [];
  vi.stubGlobal('electronAPI', {
    onOpenCodeWindowFile: (listener: () => void) => {
      menu = listener;
      return () => {};
    },
    codeWindow: { loadFile, saveFile },
    liveCapture: { getState },
    codingPanelWindow: {
      onCommand,
      offCommand: vi.fn(),
      syncToWindow: (payload: CodingPanelWindowSyncPayload) => {
        sent.push(payload);
        if (!isCodingPanelWindowSyncPayload(payload)) invalid.push(payload);
        if (payload.writerView) {
          secondary = payload;
          views.set(payload.writerView, payload);
        } else current = payload;
      },
    },
  });
  const ref = createRef<EnhancedCodePanelHandle>();
  const teamNames: string[] = [];
  const renderAt = (time: number, revision = 1, editable = true) => (
    <CodingPanelRuntime
      ref={ref}
      recordingTargets={recordingTargets}
      captureSource={session}
      codingTime={editable ? time : null}
      documentEditable={editable}
      documentRevision={revision}
      teamNames={teamNames}
      addTimelineData={write}
    />
  );
  const { rerender } = render(renderAt(2));
  act(() => send({ type: 'layout-updated', layout }));
  const documentId = current.codeWindowDocumentId!;
  const open = async () =>
    act(async () =>
      send({
        type: 'open-writer',
        documentId,
        resume: current.writers?.find((w) => w.hidden)?.view,
        target:
          !current.writers?.some((w) => w.hidden) && recordingTargets
            ? { name: 'Other', lease: recordingTargets.choices.lease }
            : undefined,
      }),
    );
  await open();
  expect(onCommand).toHaveBeenCalledTimes(1);
  if (native !== 'codes') {
    expect(secondary.writerView).toBe(current.writers?.[0]?.view);
    expect(secondary.writerView).toBeTruthy();
  }
  expect(invalid).toEqual([]);
  const post = (input: WriterInput, view = secondary.writerView!) => {
    const event = { type: 'writer-input' as const, view, input };
    expect(isCodingPanelWindowCommand(event)).toBe(true);
    send(event);
  };
  const press = (buttonId: string, peer = true) => {
    const input = {
      type: 'custom-button-click' as const,
      documentId: peer ? secondary.codeWindowDocumentId! : documentId,
      buttonId,
    };
    if (peer) post(input);
    else send(input);
  };
  return {
    press,
    send,
    post,
    write,
    ref,
    session,
    open,
    loadFile,
    saveFile,
    sent,
    first: () => current,
    invalid,
    view: (id: string) => views.get(id)!,
    second: () => secondary,
    menu: async () => act(async () => menu()),
    at: (time: number, revision = 1, editable = true) =>
      rerender(renderAt(time, revision, editable)),
  };
}
it('keeps both writers quiet between commands without freezing recording time or skipping explicit resync', async () => {
  const t = await setup();
  act(() => t.press('match'));
  t.sent.length = 0;
  for (const time of [2.1, 2.2, 3, 4]) t.at(time);
  expect(t.sent).toHaveLength(0);
  act(() => t.post({ type: 'request-sync' }));
  expect(t.sent).toEqual([t.second()]);
  act(() => t.press('label'));
  act(() => t.press('match'));
  expect(t.write.mock.calls.map((c) => [c[1], c[2], c[6]])).toEqual([
    [2, 4, [{ group: 'Part', name: 'second' }]],
  ]);
  expect(t.second().isRecording).toBe(false);
  act(() => t.press('match', false));
  expect(t.first().isRecording).toBe(true);
  t.at(6);
  act(() => t.press('match', false));
  expect(t.write.mock.calls[1].slice(1, 3)).toEqual([4, 6]);
});

it('isolates same-ID commands, pending intervals, close and reopen, and rejects retired views and timelines', async () => {
  const t = await setup();
  act(() => {
    t.press('match', false);
    t.press('label', false);
  });
  t.at(3);
  const old = t.second();
  act(() => {
    t.press('match');
    t.press('label');
    t.send({ type: 'writer-closed', view: old.writerView! });
  });
  expect(t.first().writers?.[0]?.hidden).toBe(true);
  t.at(4);
  act(() => t.press('match', false));
  expect(t.ref.current?.isRecording).toBe(true);
  await t.open();
  expect(t.loadFile).toHaveBeenCalledTimes(1);
  expect(t.second().writerView).not.toEqual(old.writerView);
  expect(t.second().codeWindowDocumentId).toBe(old.codeWindowDocumentId);
  act(() => {
    t.post(
      {
        type: 'custom-button-click',
        documentId: old.codeWindowDocumentId!,
        buttonId: 'match',
      },
      old.writerView!,
    );
    t.post({
      type: 'custom-button-click',
      documentId: t.first().codeWindowDocumentId!,
      buttonId: 'match',
    });
  });
  expect(t.write).toHaveBeenCalledTimes(1);
  t.at(6);
  act(() => t.press('match'));
  expect(t.write.mock.calls.map((c) => [c[0], c[1], c[2], c[6]])).toEqual([
    ['Row', 2, 4, [{ group: 'Part', name: 'first' }]],
    ['Row', 3, 6, [{ group: 'Part', name: 'second' }]],
  ]);
  expect(t.ref.current?.isRecording).toBe(false);
  t.at(7, 2);
  expect(t.first().writers).toBeUndefined();
  act(() => {
    t.press('match');
    t.press('match');
  });
  expect(t.write).toHaveBeenCalledTimes(2);
});
it('keeps delayed playhead and explicit capture clocks independent even when finishing together', async () => {
  vi.useFakeTimers();
  const t = await setup();
  await act(async () =>
    t.post({
      type: 'capture-clock',
      enabled: true,
      sessionId: 'take',
      documentId: t.second().codeWindowDocumentId!,
    }),
  );
  expect(t.second().captureClock?.ready).toBe(true);
  act(() => {
    t.press('match');
    t.press('match', false);
  });
  t.session.elapsedSeconds = 44;
  await act(async () => vi.advanceTimersByTimeAsync(220));
  t.at(8);
  act(() => {
    t.press('match');
    t.press('match', false);
  });
  expect(t.write.mock.calls.map((c) => c.slice(0, 3))).toEqual([
    ['Row', 41, 44],
    ['Row', 2, 8],
  ]);
});
it('resumes explicit Capture after a cancelled close only for the original recording', async () => {
  vi.useFakeTimers();
  const t = await setup();
  await act(async () =>
    t.post({
      type: 'capture-clock',
      enabled: true,
      sessionId: 'take',
      documentId: t.second().codeWindowDocumentId!,
    }),
  );
  act(() => t.press('match'));
  t.at(3, 1, false);
  act(() => t.press('match'));
  t.at(4);
  expect(t.write).not.toHaveBeenCalled();
  expect(t.ref.current?.isRecording).toBe(true);
  t.session.elapsedSeconds = 44;
  await act(async () => vi.advanceTimersByTimeAsync(220));
  act(() => t.press('match'));
  expect(t.write.mock.calls.map((c) => c.slice(0, 3))).toEqual([
    ['Row', 41, 44],
  ]);
  act(() => t.press('match'));
  t.session.elapsedSeconds = 46;
  await act(async () => vi.advanceTimersByTimeAsync(220));
  t.at(5, 1, false);
  t.session.id = 'replacement';
  t.at(6, 1, false);
  expect(t.write).toHaveBeenCalledTimes(1);
  t.at(6);
  expect(t.write.mock.calls.map((c) => c.slice(0, 3))).toEqual([
    ['Row', 41, 44],
    ['Row', 44, 46],
  ]);
  expect(t.ref.current?.isRecording).toBe(false);
});
it('rejects unscoped edits, supplied writer paths, Label mode and nested envelopes', () => {
  const view = crypto.randomUUID();
  for (const input of [
    { type: 'layout-updated', layout },
    { type: 'save-layout', layout },
    {
      type: 'save-layout',
      layout,
      saveAs: false,
      documentId: view,
      filePath: '/foreign.stcw',
    },
    { type: 'document-mode', mode: 'label', documentId: view },
    { type: 'open-writer', documentId: 'x' },
    { type: 'custom-button-click', buttonId: 'k' },
    { type: 'writer-input', view, input: { type: 'request-sync' } },
  ])
    expect(
      isCodingPanelWindowCommand({ type: 'writer-input', view, input }),
    ).toBe(false);
});

it('keeps both clocks and labels on a cancelled close, refuses duplicate menu open, resumes the pending writer', async () => {
  const t = await setup();
  act(() => {
    t.press('match', false);
    t.press('match');
    t.press('label');
  });
  const old = t.second();
  t.at(5, 1, false);
  act(() => {
    t.press('match');
    t.press('match', false);
  });
  expect(t.write).not.toHaveBeenCalled();
  expect(t.ref.current?.isRecording).toBe(true);
  t.at(6);
  expect(t.second().writerView).toBe(old.writerView);
  act(() => {
    t.press('match', false);
    t.send({ type: 'writer-closed', view: old.writerView! });
  });
  await t.menu();
  expect(t.first().statusMessage).toContain('追加の記録窓で開いています');
  expect(t.first().customLayout?.name).toBe('First');
  await t.open();
  t.at(7);
  act(() => t.press('match'));
  expect(t.write.mock.calls.map((c) => [c[0], c[1], c[2], c[6]])).toEqual([
    ['Row', 2, 6, undefined],
    ['Row', 2, 7, [{ group: 'Part', name: 'second' }]],
  ]);
});

it('checks resolved native roles without enabling unknown raw edges', async () => {
  const t = await setup('codes');
  expect(t.first().writers).toBeUndefined();
  expect(t.first().statusMessage).toContain('コードボタン');
  expect(t.write).not.toHaveBeenCalled();
});
it('opens a synthetic keyed archive in the additional view and never rewrites its native button type', async () => {
  const t = await setup('baseline');
  const button = t
    .second()
    .customLayout!.buttons.find((b) => b.scriptIdentifier === 'C1')!;
  expect(button.type).toBe('native');
  act(() => t.press(button.id));
  expect(t.second().activeCanvasButtonIds).toContain(button.id);
  expect(t.first().isRecording).toBe(false);
  t.at(5);
  act(() => t.press(button.id));
  expect(t.write).toHaveBeenCalledTimes(1);
  expect(
    t.second().customLayout!.buttons.find((b) => b.id === button.id)?.type,
  ).toBe('native');
});

it('directs a capture-clock writer into its chosen timeline while the foreground uses delayed playhead time', async () => {
  vi.useFakeTimers();
  const hidden = vi.fn((..._args: unknown[]) => 'other-id');
  const move = vi.fn(() => true);
  const note = vi.fn(() => true);
  const bindRecordingNote = vi.fn(() => note);
  const target = {
    name: 'Other',
    bindRecordingNote,
    timeline: [],
    timelineRows: [],
    addTimelineData: hidden,
    onApplyLabels: vi.fn(() => true),
    history: { canUndo: true, canRedo: false },
    move,
  };
  const t = await setup(undefined, {
    choices: { names: ['Main', 'Other'], active: 'Main', lease: 'owner:2' },
    bind: (name) => (name === 'Other' ? target : undefined),
  });
  const id = t.second().codeWindowDocumentId!;
  expect(t.second().recordingTarget?.name).toBe('Other');
  const peerLayout=t.second().customLayout!;
  act(()=>t.post({type:'document-mode',documentId:id,mode:'edit'}));
  act(()=>t.post({type:'layout-updated',documentId:id,layout:{...peerLayout,buttons:peerLayout.buttons.map(b=>
    b.id==='match'?{...b,notePrompt:'deactivation'}:b)}}));
  act(()=>t.post({type:'document-mode',documentId:id,mode:'code'}));
  await act(async () =>
    t.post({
      type: 'capture-clock',
      enabled: true,
      sessionId: 'take',
      documentId: id,
    }),
  );
  act(() => {
    t.press('match');
    t.press('match', false);
    t.press('label');
  });
  act(() =>
    t.post({ type: 'writer-history', documentId: id, direction: 'undo' }),
  );
  expect(move).not.toHaveBeenCalled();
  t.session.elapsedSeconds = 45;
  await act(async () => vi.advanceTimersByTimeAsync(230));
  t.at(8);
  act(() => {
    t.press('match');
    t.press('match', false);
  });
  expect(t.first().codeNoteRequest).toBeUndefined();
  expect(bindRecordingNote).toHaveBeenCalledWith('other-id','Row');
  const reply={type:'answer-code-note' as const,documentId:id,note:{id:t.second().codeNoteRequest!.id,text:'background'}};
  act(()=>t.send(reply));
  expect(note).not.toHaveBeenCalled();
  act(()=>t.post(reply));
  expect(note).toHaveBeenCalledWith('background');
  expect(t.invalid).toEqual([]);
  expect(hidden.mock.calls.map((c) => [...c.slice(0, 3), c[6]])).toEqual([
    ['Row', 41, 45, [{ group: 'Part', name: 'second' }]],
  ]);
  expect(t.write.mock.calls.map((c) => c.slice(0, 3))).toEqual([['Row', 2, 8]]);
  act(() =>
    t.post({ type: 'writer-history', documentId: id, direction: 'undo' }),
  );
  expect(move).toHaveBeenCalledWith('undo');
});

it('routes same-name STCW reads in both directions, invalidates old presses on switch and close, and keeps the owner note batch', async () => {
  const t = await setup();
  t.loadFile.mockResolvedValueOnce({
    ...file,
    filePath: '/fixture/main.stcw',
    codeWindow: { version: 6, layout },
  });
  await t.menu();
  act(() => t.send({ type: 'request-sync' }));
  const main = t.first().codeWindowDocumentId!,
    other = t.second().codeWindowDocumentId!;
  const label = (name: string) => ({
    ...file,
    filePath: '/fixture/' + name + '.stcw',
    codeWindow: {
      version: 3,
      layout: {
        ...layout,
        name,
        buttons: [
          {
            ...layout.buttons[2],
            id: 'pair',
            labelValue: 'placeholder',
            scriptSource:
              'IF (BUTTON "Row" STATE IN WINDOW "First"=1 AND BUTTON "Phase" STATE IN WINDOW "Second"=1,RENAME "Recorded")',
          },
        ],
      },
    },
  });
  t.loadFile.mockResolvedValueOnce(label('FromMain'));
  await act(async () =>
    t.send({ type: 'open-linked-labels', documentId: main }),
  );
  t.loadFile.mockResolvedValueOnce(label('FromOther'));
  await act(async () =>
    t.post({ type: 'open-linked-labels', documentId: other }),
  );
  const mainPress = () =>
    t.send({
      type: 'custom-button-click',
      documentId: main,
      buttonId: 'match',
    });
  act(() => {
    mainPress();
    t.press('match');
  });
  const snapshot = (p: CodingPanelWindowSyncPayload) => {
    expect(isCodingPanelWindowSyncPayload(p)).toBe(true);
    expect(p.linkedLabels?.batch).toBeTruthy();
    return {
      type: 'linked-label' as const,
      token: p.linkedLabels!.token,
      batch: p.linkedLabels!.batch!,
      buttonId: 'pair',
    };
  };
  const noteBatch = t.first().activeCodeBatch;
  const stale = snapshot(t.first());
  act(() => t.press('phase'));
  expect(t.first().activeCodeBatch).toBe(noteBatch);
  expect(t.first().linkedLabels?.batch).not.toBe(stale.batch);
  expect(t.first().linkedLabels?.reference?.entries).toEqual([
    { field: 'state', key: 'Phase', value: '1' },
  ]);
  expect(t.second().linkedLabels?.reference?.entries).toEqual([
    { field: 'state', key: 'Row', value: '1' },
  ]);
  // Closing the primary view must invalidate the reference in the
  // opposite direction even before React commits the pending close.
  const closing = snapshot(t.second());
  act(() => {
    t.send({ type: 'end-label-navigation' });
    t.send({
      type: 'writer-reader',
      view: t.second().writerView!,
      input: closing,
    });
  });
  expect(t.second().linkedLabels?.reference).toBeUndefined();
  expect(t.second().labelSelections).toEqual({ Row: {} });
  act(() => t.send({ type: 'request-sync' }));
  t.loadFile.mockResolvedValueOnce(label('FromMain'));
  await act(async () =>
    t.send({ type: 'open-linked-labels', documentId: main }),
  );
  const valid = snapshot(t.second());
  act(() => {
    t.send(stale);
    t.send({
      type: 'writer-reader',
      view: t.second().writerView!,
      input: valid,
    });
  });
  const retired = snapshot(t.first());
  act(() => {
    t.send({ type: 'writer-closed', view: t.second().writerView! });
    t.send(retired);
  });
  expect(t.first().linkedLabels?.reference).toBeUndefined();
  act(() => t.send(retired));
  await act(async () =>
    t.send({
      type: 'open-writer',
      documentId: main,
      resume: t.first().writers?.[0].view,
    }),
  );
  expect(t.first().linkedLabels?.batch).not.toBe(retired.batch);
  t.at(6);
  act(() => {
    t.send(retired);
    mainPress();
    t.press('match');
  });
  expect(t.write.mock.calls.map((c) => [...c.slice(0, 3), c[6]])).toEqual([
    ['Row', 2, 6, undefined],
    ['Row', 2, 6, [{ group: 'Part', name: 'Recorded' }]],
  ]);
});

it('evaluates a label across two independently named writers, rejecting duplicate names, stale clicks and crossed senders', async () => {
  const t = await setup();
  t.loadFile.mockResolvedValueOnce({
    ...file,
    filePath: '/fixture/main.stcw',
    codeWindow: { version: 6, layout },
  });
  await t.menu();
  act(() => t.send({ type: 'request-sync' }));
  const documentId = t.first().codeWindowDocumentId!;
  const add = async (name: string, path: string) => {
    t.loadFile.mockResolvedValueOnce({
      ...file,
      filePath: '/fixture/' + path + '.stcw',
      codeWindow: { version: 6, layout: { ...layout, name } },
    });
    await act(async () => t.send({ type: 'open-writer', documentId }));
  };
  await add('Third', 'third');
  const [second, third] = t.first().writers!;
  const click = (view: string, id: string, sender = view) =>
    t.post(
      {
        type: 'custom-button-click',
        documentId: t.view(sender).codeWindowDocumentId!,
        buttonId: id,
      },
      view,
    );
  const main = () =>
    t.send({ type: 'custom-button-click', buttonId: 'match', documentId });
  t.loadFile.mockResolvedValueOnce({
    ...file,
    filePath: '/fixture/reader.stcw',
    codeWindow: {
      version: 3,
      layout: {
        ...layout,
        name: 'Reader',
        buttons: [
          {
            ...layout.buttons[2],
            id: 'mixed',
            labelValue: 'placeholder',
            scriptSource:
              'IF (BUTTON "Row" STATE IN WINDOW "Second"=1 AND BUTTON "Phase" STATE IN WINDOW "Third"=1,RENAME "Together")',
          },
        ],
      },
    },
  });
  await act(async () => t.send({ type: 'open-linked-labels', documentId }));
  act(() => {
    main();
    click(second.view, 'match');
    click(third.view, 'phase', second.view);
  });
  expect(t.view(third.view).activeCanvasButtonIds).not.toContain('phase');
  act(() => click(third.view, 'phase'));
  const label = () => t.first().linkedLabels!;
  const press = () => ({
    type: 'linked-label' as const,
    token: label().token,
    batch: label().batch!,
    buttonId: 'mixed',
  });
  expect(label().reference?.additional).toHaveLength(1);
  expect(
    [label().reference!, ...label().reference!.additional!]
      .map((v) => [v.name, v.entries[0]?.value])
      .sort(),
  ).toEqual([
    ['Second', '1'],
    ['Third', '1'],
  ]);
  const stale = press();
  await add('Third', 'duplicate');
  expect(t.first().statusMessage).toContain('「Third」と同名');
  expect(label().reference?.name).toBe('Second');
  expect(label().reference?.additional).toBeUndefined();
  const fourth = t.first().writers![2];
  const before = t.loadFile.mock.calls.length;
  await act(async () => t.send({ type: 'open-writer', documentId }));
  expect(t.loadFile.mock.calls).toHaveLength(before);
  act(() => {
    t.send(stale);
    t.send(press());
  });
  expect(t.first().labelSelections).toEqual({ Row: {} });
  const choices = () => label().choices![0];
  const select = (id: string) => ({
    type: 'select-label-source' as const,
    documentId,
    token: label().token,
    name: 'Third',
    id,
  });
  expect(choices().options).toHaveLength(2);
  expect(isCodingPanelWindowSyncPayload(t.first())).toBe(true);
  expect(isCodingPanelWindowCommand(select('path.stcw'))).toBe(false);
  const option = (fileName: string) => choices().options.find(o=>o.title.startsWith(fileName+' · '))!;
  const selected = option('third.stcw');
  expect(selected.title.endsWith(t.view(third.view).referenceBadge!)).toBe(true);
  const duplicate = option('duplicate.stcw');
  act(() => t.send(select(crypto.randomUUID())));
  expect(label().reference?.additional).toBeUndefined();
  act(() => t.send(select(selected.id)));
  const fromThird = press();
  expect(choices().selected).toBe(selected.id);
  expect(label().reference?.additional?.[0].entries[0].value).toBe('1');
  act(() => {
    t.send(select(duplicate.id));
    t.send(fromThird);
  });
  expect(label().reference?.additional?.[0].entries[0].value).toBe('0');
  expect(t.first().labelSelections).toEqual({Row:{}});
  act(() => click(fourth.view, 'phase'));
  expect(choices().selected).toBe(duplicate.id);
  expect(label().reference?.additional?.[0].entries[0].value).toBe('1');
  const fromFourth = press();
  act(() => click(fourth.view, 'phase'));
  act(() => t.send({ type: 'writer-closed', view: fourth.view }));
  expect(label().reference?.additional).toBeUndefined();
  expect(choices().selected).toBeUndefined();
  act(() => { t.send(select(duplicate.id)); t.send(fromFourth); });
  expect(t.first().labelSelections).toEqual({Row:{}});
  act(() => t.send(select(selected.id)));
  expect(t.first().statusMessage ?? '').not.toContain('「Third」と同名');
  expect(label().reference?.additional).toHaveLength(1);
  act(() => t.send(stale));
  expect(t.first().labelSelections).toEqual({ Row: {} });
  const accepted = press();
  await add('Unrelated', 'extra');
  const extra = t.first().writers![2];
  act(() => click(extra.view, 'phase'));
  expect(label().batch).toBe(accepted.batch);
  act(() => {
    t.send({ type: 'writer-closed', view: extra.view });
    t.send(accepted);
  });
  t.at(6);
  act(() => {
    main();
    click(second.view, 'match');
  });
  expect(t.write.mock.calls.map((c) => [...c.slice(0, 3), c[6]])).toEqual([
    ['Row', 2, 6, [{ group: 'Part', name: 'Together' }]],
    ['Row', 2, 6, undefined],
  ]);
  expect(t.invalid).toEqual([]);
});

it('retains the capture clock on one writer while another uses the delayed playhead and both have the same IDs', async () => {
  vi.useFakeTimers();
  const t = await setup();
  const second = t.second();
  const view = second.writerView!;
  const documentId = second.codeWindowDocumentId!;
  await act(async () =>
    t.post(
      { type: 'capture-clock', enabled: true, sessionId: 'take', documentId },
      view,
    ),
  );
  t.loadFile.mockResolvedValueOnce({
    ...file,
    filePath: '/fixture/third.stcw',
    codeWindow: { version: 6, layout: { ...layout, name: 'Third' } },
  });
  await t.open();
  const third = t.second();
  const hit = (w: CodingPanelWindowSyncPayload) =>
    t.post(
      {
        type: 'custom-button-click',
        buttonId: 'match',
        documentId: w.codeWindowDocumentId!,
      },
      w.writerView!,
    );
  act(() => {
    hit(second);
    hit(third);
    t.press('match', false);
  });
  t.session.elapsedSeconds = 45;
  await act(async () => vi.advanceTimersByTimeAsync(230));
  t.at(7);
  act(() => {
    t.send({ type: 'writer-closed', view });
    hit(second);
    hit(third);
  });
  expect(t.write.mock.calls.map((c) => c.slice(0, 3))).toEqual([['Row', 2, 7]]);
  await t.open();
  const resumed = t.view(t.first().writers![0].view);
  expect(resumed.codeWindowDocumentId).toBe(documentId);
  expect(resumed.writerView).not.toBe(view);
  t.at(8);
  act(() => {
    hit(second);
    hit(resumed);
    t.press('match', false);
  });
  expect(t.write.mock.calls.map((c) => c.slice(0, 3))).toEqual([
    ['Row', 2, 7],
    ['Row', 41, 45],
    ['Row', 2, 8],
  ]);
  expect(t.invalid).toEqual([]);
});

it('keeps a cancelled edit with its original owner, and adopts only its chosen working copy in Report', async () => {
  const t = await setup();
  const documentId = t.second().codeWindowDocumentId!;
  const original = t.second().customLayout!;
  const updated = { ...original, name: 'Updated' };
  const mode = (mode: 'code' | 'edit' | 'report') =>
    t.post({ type: 'document-mode', documentId, mode });
  const edit = () =>
    t.post({ type: 'layout-updated', documentId, layout: updated });
  act(() => {
    t.press('match');
    mode('edit');
    edit();
  });
  expect(t.second().codeWindowResumeMode).toBe('code');
  expect(t.second().customLayout).toEqual(original);
  t.at(4);
  act(() => t.press('match'));
  act(() => mode('edit'));
  act(() => {
    edit();
    t.press('match');
    t.press('match', false);
  });
  expect(t.second().customLayout?.name).toBe('Updated');
  expect(t.first().customLayout?.name).toBe('First');
  expect(t.first().isRecording).toBe(true);
  expect(t.second().isRecording).toBe(false);
  const save = (saveAs: boolean) =>
    t.post({ type: 'save-layout', documentId, layout: updated, saveAs });
  t.saveFile.mockResolvedValueOnce(null);
  await act(async () => save(true));
  const retired = t.second().writerView!;
  act(() => t.send({ type: 'writer-closed', view: retired }));
  expect(t.first().writers?.[0].hidden).toBe(true);
  expect(t.ref.current?.hasUnsavedWriters).toBe(true);
  await t.open();
  expect(t.second().customLayout?.name).toBe('Updated');
  expect(t.second().codeWindowResumeMode).toBe('edit');
  act(() => mode('report'));
  await act(async () => save(true));
  expect(t.second().codeWindowFilePath).toBe('/fixture/New.stcw');
  act(() =>
    t.post(
      { type: 'save-layout', documentId, layout: original, saveAs: false },
      retired,
    ),
  );
  await act(async () => save(false));
  expect(t.ref.current?.hasUnsavedWriters).toBe(false);
  expect(t.saveFile).toHaveBeenCalledTimes(3);
  expect(t.saveFile.mock.calls[2][1]).toBe('/fixture/New.stcw');
  expect(t.first().isRecording).toBe(true);
  expect(t.second().isRecording).toBe(false);
  expect(t.invalid).toEqual([]);
});

it('delivers explicit Report DOWN/UP to the named live writer once, never to the sender or a closed window', async()=>{
 const t=await setup();
 const documentId=t.first().codeWindowDocumentId!;
 const stats:CodeWindowLayout={...layout,buttons:['DOWN','UP'].map((op,i)=>({
   id:op,name:op,type:'inactive',x:i*48,y:0,width:44,height:30,
   scriptSource:'PUSH BUTTON "Row" '+op+' IN WINDOW "Second"',
 }))};
 act(()=>t.send({type:'layout-updated',layout:stats,documentId}));
 act(()=>t.send({type:'document-mode',documentId,mode:'report'}));
 const ticket=(id:string)=>t.first().statisticalPush?.find(item=>item.id===id)?.ticket;
 const press=(token:string)=>{
   const event={type:'statistical-push' as const,documentId,ticket:token};
   expect(isCodingPanelWindowCommand(event)).toBe(true);
   act(()=>t.send(event));
 };
 const first=ticket('DOWN');
 expect(first).toBeTruthy();
 expect(ticket('UP')).toBeUndefined();
 press(first!);
 expect(t.second().isRecording).toBe(true);
 press(first!);
 expect(t.write).not.toHaveBeenCalled();
 t.at(7);
 press(ticket('UP')!);
 expect(t.write.mock.calls.map(c=>c.slice(0,3))).toEqual([['Row',2,7]]);
 const token=ticket('DOWN')!;
 act(()=>t.send({type:'writer-closed',view:t.second().writerView!}));
 press(token);
 expect(t.ref.current?.isRecording).toBe(false);
 expect(t.invalid).toEqual([]);
});

it('addresses same-title input windows by badge, and sends unqualified PUSH to the last focused live input',async()=>{
 const t=await setup();
 const documentId=t.first().codeWindowDocumentId!;
 t.loadFile.mockResolvedValueOnce({...file,filePath:'/fixture/alternate.stcw',
   codeWindow:{version:6,layout:{...layout,name:'Second'}}});
 await act(async()=>t.send({type:'open-writer',documentId}));
 const [one,two]=t.first().writers!;
 const stats:CodeWindowLayout={...layout,buttons:['DOWN IN WINDOW "Second"','UP'].map((op,i)=>({
   id:String(i),name:op,type:'inactive',x:i*48,y:0,width:44,height:30,
   scriptSource:'PUSH BUTTON "Row" '+op,
 }))};
 act(()=>t.send({type:'layout-updated',layout:stats,documentId}));
 act(()=>t.send({type:'document-mode',documentId,mode:'report'}));
 const ops=()=>t.first().statisticalPush!;
 const focus=(view:string,active=true)=>act(()=>t.send({type:'writer-foreground',view,active}));
 const press=(ticket:string)=>act(()=>t.send({type:'statistical-push',documentId,ticket}));
 const choices=ops()[0].choices!;
 expect(choices).toHaveLength(2);
 expect(ops()[0].ticket).toBeUndefined();
 press(choices.find(c=>c.badge===t.view(two.view).referenceBadge)!.ticket!);
 expect(t.view(one.view).isRecording).toBe(false);
 expect(t.view(two.view).isRecording).toBe(true);
 t.at(7);
 expect(ops()[1].ticket).toBeUndefined();
 focus(two.view);
 const token=ops()[1].ticket!;
 expect(token).toBeTruthy();
 focus(one.view);
 press(token);
 expect(t.write).not.toHaveBeenCalled();
 focus(two.view);
 focus(two.view,false);
 expect(ops()[1].ticket).toBeUndefined();
 focus(two.view);
 press(ops()[1].ticket!);
 expect(t.write.mock.calls.map(c=>c.slice(0,3))).toEqual([['Row',2,7]]);
 expect(t.invalid).toEqual([]);
});
