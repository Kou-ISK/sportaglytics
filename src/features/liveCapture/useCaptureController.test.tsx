// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CaptureSnapshot, ILiveCaptureAPI } from '../../types/liveCapture';
import { useCaptureController } from './useCaptureController';

afterEach(() => {
  Reflect.deleteProperty(window, 'electronAPI');
});

it('coalesces hidden progress without losing stop ownership, restoration or final state', async () => {
  let publish!: (snapshot: CaptureSnapshot | null) => void;
  let show!: (visible: boolean) => void;
  const stop = vi.fn(async () => undefined);
  const api: Pick<
    ILiveCaptureAPI,
    | 'onState'
    | 'onPreviewVisibility'
    | 'onStopRequest'
    | 'getState'
    | 'capabilities'
    | 'stop'
  > = {
    onState: (cb) => {
      publish = cb;
      return vi.fn();
    },
    onPreviewVisibility: (cb) => {
      show = cb;
      return vi.fn();
    },
    onStopRequest: () => vi.fn(),
    getState: async () => null,
    capabilities: async () => ({ network: true }),
    stop,
  };
  Object.defineProperty(window, 'electronAPI', {
    configurable: true,
    value: { liveCapture: api },
  });
  const sample: CaptureSnapshot = {
    id: 'capture',
    name: 'Synthetic',
    packagePath: '/sample.stpkg',
    phase: 'recording',
    inputs: [],
    mediaAngles: [],
    elapsedSeconds: 2,
    availableEndSeconds: 2,
  };
  let renders = 0;
  const hook = renderHook(() => {
    renders++;
    return useCaptureController();
  });
  await act(async () => {
    show(true);
    publish(sample);
  });
  act(() => show(false));
  const start = renders;
  for (const elapsedSeconds of [4, 6, 8, 5])
    act(() => publish({ ...sample, elapsedSeconds }));
  expect(renders).toBe(start);
  act(() => show(true));
  expect(hook.result.current.snapshot?.elapsedSeconds).toBe(8);
  act(() => show(false));
  act(() => publish({ ...sample, elapsedSeconds: 10 }));
  await act(async () => {
    await hook.result.current.stop();
  });
  expect(stop).toHaveBeenCalledWith('capture');
  act(() => publish({ ...sample, phase: 'completed', elapsedSeconds: 11 }));
  expect(hook.result.current.snapshot?.phase).toBe('completed');
  hook.unmount();
});
