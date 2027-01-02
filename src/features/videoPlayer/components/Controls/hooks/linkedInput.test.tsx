// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import type { CodingPanelWindowSyncPayload } from '../../../../../types/ipc/codingPanelWindow';
import * as playback from '../../../shared/nativePlayback/nativePlaybackRegistry';
import { useEnhancedCodePanelController } from './useEnhancedCodePanelController';

vi.mock('../../../../../contexts/ActionPresetContext', () => ({
  useActionPreset: () => ({ activeActions: [] }),
}));
vi.mock('../../../../../hooks/useSettings', () => ({
  useSettings: () => ({ settings: {} }),
}));
vi.mock('./useCodingPanelCommands', () => ({
  useCodingPanelCommands: () => {},
}));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const layout: CodeWindowLayout = {
  id: 'doc',
  name: 'Clock',
  canvasHeight: 40,
  canvasWidth: 400,
  buttons: ['Phase', 'Event', 'Result', 'Next'].map((id, i) => ({
    id,
    name: id,
    type: i === 2 ? 'label' : 'action',
    x: i * 90,
    y: 0,
    width: 80,
    height: 32,
    ...(i === 2 ? { labelTargetMode: 'linked', labelValue: 'Won' } : {}),
  })),
  buttonLinks: [
    { id: '1', fromButtonId: 'Phase', toButtonId: 'Event', type: 'start' },
    {
      id: '2',
      fromButtonId: 'Result',
      toButtonId: 'Event',
      type: 'deactivate',
    },
    { id: '3', fromButtonId: 'Result', toButtonId: 'Next', type: 'start' },
  ],
};
function mount() {
  const session = {
    id: 'take',
    name: 'Synthetic',
    packagePath: 'example.stpkg',
    phase: 'recording' as const,
    elapsedSeconds: 31,
    availableEndSeconds: 24,
    mediaAngles: [],
    inputs: [
      {
        id: 'a',
        name: 'one',
        phase: 'recording' as const,
        kind: 'device' as const,
        segmentCount: 12,
        recordedSeconds: 24,
      },
    ],
  };
  const syncToWindow = vi.fn();
  vi.stubGlobal('electronAPI', {
    codingPanelWindow: { syncToWindow },
    liveCapture: { getCodingClock: async () => ({ ...session }) },
  });
  const add = vi.fn();
  const props = {
    codingTime: 1,
    codingSeekPending: false,
    documentRevision: 1,
    capturing: true,
  };
  const hook = renderHook(
    ({ capturing, ...state }) =>
      useEnhancedCodePanelController({
        ...state,
        addTimelineData: add,
        teamNames: [],
        captureSource: capturing ? session : undefined,
      }),
    { initialProps: props },
  );
  const snapshot = (): CodingPanelWindowSyncPayload =>
    syncToWindow.mock.lastCall![0];
  const send = (command: Parameters<typeof hook.result.current.receive>[0]) =>
    act(() => hook.result.current.receive(command));
  send({ type: 'layout-updated', layout });
  const documentId = snapshot().codeWindowDocumentId!;
  send({ type: 'document-mode', mode: 'code', documentId });
  const button = (buttonId: string) => ({
    type: 'custom-button-click' as const,
    buttonId,
    documentId,
    linkedInputBatch: snapshot().linkedInputBatch,
  });
  const press = (id: string) => send(button(id));
  const key = (id: string) =>
    act(() => hook.result.current.triggerAction('', id, id));
  const move = (codingTime: number, patch: Partial<typeof props> = {}) =>
    hook.rerender({ ...props, codingTime, ...patch });
  const active = () => Object.keys(snapshot().activeRecordings);
  const cancel = () =>
    send({
      type: 'finish-active-codes',
      action: 'cancel',
      documentId,
      batch: snapshot().activeCodeBatch!,
    });
  return {
    session,
    active,
    add,
    snapshot,
    send,
    press,
    key,
    button,
    cancel,
    move,
    documentId,
  };
}

it('binds a result to the exact displayed participants through same-time cancellation, seek and replacement', () => {
  const m = mount();
  const idle = m.button('Phase');
  expect(idle.linkedInputBatch).toBeTruthy();
  m.press('Phase');
  expect(m.active()).toEqual(['Phase', 'Event']);
  const old = m.button('Result');
  m.cancel();
  m.send(idle);
  expect(m.active()).toEqual([]);
  m.key('Phase');
  m.send(old);
  m.send({ ...m.button('Result'), documentId: 'other' });
  m.send({ ...m.button('Result'), linkedInputBatch: undefined });
  const direct = m.button('Result');
  m.move(2);
  expect(m.snapshot().linkedInputBatch).toBe(direct.linkedInputBatch);
  act(() => {
    window.dispatchEvent(
      new CustomEvent('video-seek-start', {
        detail: { time: 8, seekMode: 'exact' },
      }),
    );
    m.send(direct);
  });
  m.move(8);
  m.send(direct);
  expect(m.active()).toEqual(['Phase', 'Event']);
  expect(m.add).not.toHaveBeenCalled();
  const prior = m.button('Result');
  m.move(8, { codingSeekPending: true });
  m.key('Result');
  m.press('Result');
  m.move(3);
  m.send(prior);
  expect(m.active()).toEqual(['Phase', 'Event']);
  expect(m.add).not.toHaveBeenCalled();
  m.press('Result');
  expect(m.add.mock.calls[0].slice(0, 3)).toEqual(['Event', 1, 3]);
  expect(m.add.mock.calls[0][6]).toEqual([{ group: 'Result', name: 'Won' }]);
  expect(m.active()).toEqual(['Phase', 'Next']);
  const end = m.button('Next');
  m.move(5, { documentRevision: 2 });
  m.send(end);
  expect(m.active()).toEqual([]);
  expect(m.add).toHaveBeenCalledTimes(1);
});

it('keeps the recording clock independent from pending seeks and consumes its last sample once on stop', async () => {
  vi.useFakeTimers();
  const native = { seekRevision: 1, hasConfirmedSeek: false };
  vi.mocked(vi.spyOn(playback, 'getNativePlayback'), {
    partial: true,
  }).mockReturnValue(native);
  const m = mount();
  m.press('Phase');
  m.key('Phase');
  expect(m.active()).toEqual([]);
  native.hasConfirmedSeek = true;
  const stale = m.button('Phase');
  const toggle = (enabled: boolean) =>
    m.send({
      type: 'capture-clock',
      documentId: m.documentId,
      sessionId: 'take',
      enabled,
    });
  toggle(true);
  await act(() => vi.advanceTimersByTimeAsync(1));
  m.send(stale);
  expect(m.active()).toEqual([]);
  m.press('Phase');
  const result = m.button('Result');
  act(() => {
    window.dispatchEvent(new CustomEvent('video-seek-start'));
  });
  m.move(2, { codingSeekPending: true });
  native.hasConfirmedSeek = false;
  m.session.elapsedSeconds = 33;
  await act(() => vi.advanceTimersByTimeAsync(205));
  m.send(result);
  expect(m.add.mock.calls[0].slice(0, 3)).toEqual(['Event', 31, 33]);
  expect(m.active()).toEqual(['Phase', 'Next']);
  m.session.elapsedSeconds = 35;
  await act(() => vi.advanceTimersByTimeAsync(205));
  m.move(1, { capturing: false });
  m.key('Phase');
  m.move(4, { capturing: false });
  expect(m.active()).toEqual([]);
  expect(m.add.mock.calls.map((row) => row.slice(0, 3))).toEqual([
    ['Event', 31, 33],
    ['Phase', 31, 35],
    ['Next', 33, 35],
  ]);
  toggle(false);
  native.hasConfirmedSeek = true;
  m.key('Phase');
  expect(m.active()).toEqual(['Phase', 'Event']);
});
