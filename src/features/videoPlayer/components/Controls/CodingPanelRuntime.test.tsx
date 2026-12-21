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
vi.mock('../../../../contexts/ActionPresetContext', () => ({
  useActionPreset: () => ({ activeActions: [] }),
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
  let menu = () => {};

  const invalid: unknown[] = [];
  vi.stubGlobal('electronAPI', {
    onOpenCodeWindowFile: (listener: () => void) => {
      menu = listener;
      return () => {};
    },
    codeWindow: { loadFile },
    liveCapture: { getState },
    codingPanelWindow: {
      onCommand,
      offCommand: vi.fn(),
      syncToWindow: (payload: CodingPanelWindowSyncPayload) => {
        if (!isCodingPanelWindowSyncPayload(payload)) invalid.push(payload);
        if (payload.writerView) secondary = payload;
        else current = payload;
      },
    },
  });
  const ref = createRef<EnhancedCodePanelHandle>();
  const renderAt = (time: number, revision = 1, editable = true) => (
    <CodingPanelRuntime
      ref={ref}
      recordingTargets={recordingTargets}
      captureSource={session}
      codingTime={editable ? time : null}
      documentEditable={editable}
      documentRevision={revision}
      teamNames={[]}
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
        target: recordingTargets
          ? { name: 'Other', lease: recordingTargets.choices.lease }
          : undefined,
      }),
    );
  await open();
  expect(onCommand).toHaveBeenCalledTimes(1);
  if (native !== 'codes') {
    expect(secondary.writerView).toBe(current.otherWriter?.view);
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
    first: () => current,
    second: () => secondary,
    menu: async () => act(async () => menu()),
    at: (time: number, revision = 1, editable = true) =>
      rerender(renderAt(time, revision, editable)),
  };
}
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
  expect(t.first().otherWriter?.hidden).toBe(true);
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
  expect(t.first().otherWriter).toBeUndefined();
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
it('rejects embedded document edits, missing identities and nested envelopes', () => {
  const view = crypto.randomUUID();
  for (const input of [
    { type: 'layout-updated', layout },
    { type: 'save-layout', layout },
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
  expect(t.first().otherWriter).toBeUndefined();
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
  const target = {
    name: 'Other',
    timeline: [],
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
  expect(hidden.mock.calls.map((c) => [...c.slice(0, 3), c[6]])).toEqual([
    ['Row', 41, 45, [{ group: 'Part', name: 'second' }]],
  ]);
  expect(t.write.mock.calls.map((c) => c.slice(0, 3))).toEqual([['Row', 2, 8]]);
  act(() =>
    t.post({ type: 'writer-history', documentId: id, direction: 'undo' }),
  );
  expect(move).toHaveBeenCalledWith('undo');
});
