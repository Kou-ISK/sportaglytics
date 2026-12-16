// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from 'vitest';
import { captureSeconds, useCaptureCodingClock } from './useCaptureCodingClock';

const owner = {
  id: 'active', phase: 'recording' as const, elapsedSeconds: 20,
  packagePath: 'active.stpkg',
  inputs: [{ id: 'cam', phase: 'recording' as const, name: 'Camera', kind: 'device' as const,
    segmentCount: 8, recordedSeconds: 16 }],
};

it('uses only the current session clock, independent of the written duration', () => {
  expect(captureSeconds(owner, owner)).toBe(20);
  const unavailable = { ...owner.inputs[0], id: 'unavailable', segmentCount: 0,
    phase: 'disconnected' as const, recordedSeconds: 0 };
  expect(captureSeconds(owner, { ...owner, inputs: [...owner.inputs, unavailable] })).toBe(20);
  expect(captureSeconds(owner, { ...owner, inputs: [unavailable] })).toBeNull();
  expect(captureSeconds(owner, null)).toBeNull();
  expect(captureSeconds(owner, { ...owner, id: 'old' })).toBeNull();
  expect(captureSeconds(owner, { ...owner, packagePath: 'other.stpkg' })).toBeNull();
  expect(captureSeconds(owner, { ...owner, phase: 'stopping' })).toBeNull();
  expect(captureSeconds(owner, { ...owner, elapsedSeconds: NaN })).toBeNull();
  expect(captureSeconds(owner, { ...owner, inputs: [] })).toBeNull();
  expect(captureSeconds(owner, {
    ...owner, inputs: [...owner.inputs, { ...owner.inputs[0], phase: 'disconnected' }],
  })).toBeNull();
});

it('blocks an interrupted clock until explicit release and never reuses it for a different file', async () => {
  const read = vi.fn().mockResolvedValue(owner);
  const api = Object.getOwnPropertyDescriptor(window, 'electronAPI');
  Object.defineProperty(window, 'electronAPI', { configurable: true, value: { liveCapture: { getState: read } } });
  const hook = renderHook(
    ({ connected, scope }) => useCaptureCodingClock(connected ? owner : undefined, scope, 1, 3),
    { initialProps: { connected: true, scope: 'A' } },
  );
  try {
    expect(hook.result.current.getCurrentTime()).toBe(3);
    expect(read).not.toHaveBeenCalled();
    await act(async () => { hook.result.current.select(hook.result.current.identity); });
    expect(hook.result.current.getCurrentTime()).toBe(20);
    hook.rerender({ connected: false, scope: 'A' });
    expect(hook.result.current.interrupted).toBe(true);
    expect(hook.result.current.getCurrentTime()).toBeNull();
    expect(hook.result.current.last.current).toBe(20);
    hook.rerender({ connected: true, scope: 'A' });
    expect(hook.result.current.getCurrentTime()).toBeNull();
    hook.rerender({ connected: true, scope: 'B' });
    expect(hook.result.current.interrupted).toBe(false);
    expect(hook.result.current.getCurrentTime()).toBeNull();
    act(() => hook.result.current.select(undefined));
    expect(hook.result.current.getCurrentTime()).toBe(3);
  } finally {
    hook.unmount();
    if (api) Object.defineProperty(window, 'electronAPI', api);
    else Reflect.deleteProperty(window, 'electronAPI');
  }
});
