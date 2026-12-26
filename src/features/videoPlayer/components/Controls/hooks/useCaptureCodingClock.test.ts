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

it('keeps the owner clock fresh across ordinary IPC latency but never accepts an expired sample', async () => {
  vi.useFakeTimers();
  const api = Object.getOwnPropertyDescriptor(window, 'electronAPI');
  let pending = 0;
  let peak = 0;
  const read = vi.fn(() => {
    pending++;
    peak = Math.max(peak, pending);
    const started = performance.now();
    return new Promise<typeof owner>(resolve => setTimeout(() => {
      pending--;
      resolve({ ...owner, elapsedSeconds: 20 + started / 1000 });
    }, started < 400 ? 180 : 550));
  });
  Object.defineProperty(window, 'electronAPI', {
    configurable: true, value: { liveCapture: { getState: read } },
  });
  const hook = renderHook(() => useCaptureCodingClock(owner, 'A', 1, 3));
  const advance = async (ms: number) => {
    await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  };
  try {
    act(() => hook.result.current.select(hook.result.current.identity));
    await advance(180);
    expect(hook.result.current.getCurrentTime()).toBe(20);
    // At 520ms the initial sample is stale. Two healthy 180ms requests
    // must not leave a hole at the handoff to the second sample.
    await advance(340);
    expect(hook.result.current.getCurrentTime()).toBeCloseTo(20.2, 6);
    // The previous sample expires at 700ms. The next reply is still in
    // flight until 950ms. A focused PUSH in this gap must not see "ready".

    await advance(180);
    expect(hook.result.current.getCurrentTime()).toBeNull();
    expect(hook.result.current.ready).toBe(false);
    await advance(250);
    expect(hook.result.current.getCurrentTime()).toBeNull();
    expect(hook.result.current.last.current).toBeCloseTo(20.2, 6);
    expect(peak).toBe(1);
    act(() => hook.result.current.select(undefined));
    const calls = read.mock.calls.length;
    await advance(1500);
    expect(hook.result.current.getCurrentTime()).toBe(3);
    expect(read.mock.calls.length).toBe(calls);
  } finally {
    hook.unmount();
    vi.useRealTimers();
    if (api) Object.defineProperty(window, 'electronAPI', api);
    else Reflect.deleteProperty(window, 'electronAPI');
  }
});

it('withdraws ready before a slow reply and recovers without replaying input', async () => {
  vi.useFakeTimers();
  const api = Object.getOwnPropertyDescriptor(window, 'electronAPI');
  const read = vi.fn().mockResolvedValueOnce(owner).mockImplementation(() =>
    new Promise(resolve => setTimeout(() => resolve({ ...owner, elapsedSeconds: 21 }), 400)));
  Object.defineProperty(window, 'electronAPI', {
    configurable: true, value: { liveCapture: { getState: read } },
  });
  const hook = renderHook(() => useCaptureCodingClock(owner, 'A', 1, 3));
  const move = async (ms: number) => {
    await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  };
  try {
    await act(async () => { hook.result.current.select(hook.result.current.identity); });
    await move(499);
    expect(hook.result.current.getCurrentTime()).toBe(20);
    await move(1);
    expect(hook.result.current.getCurrentTime()).toBeNull();
    expect(hook.result.current.ready).toBe(false);
    expect(hook.result.current.last.current).toBe(20);
    await move(100);
    expect(hook.result.current.ready).toBe(true);
    expect(hook.result.current.getCurrentTime()).toBe(21);
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    hook.unmount();
    vi.useRealTimers();
    if (api) Object.defineProperty(window, 'electronAPI', api);
    else Reflect.deleteProperty(window, 'electronAPI');
  }
});

it('uses one clock sample and deadline even between an IPC reply and the next render', async () => {
  vi.useFakeTimers();
  const api = Object.getOwnPropertyDescriptor(window, 'electronAPI');
  const getState = vi.fn().mockResolvedValue(owner);
  const getCodingClock = vi.fn().mockResolvedValueOnce(owner)
    .mockResolvedValueOnce({ ...owner, elapsedSeconds: 20.2 }).mockResolvedValue(null);
  Object.defineProperty(window, 'electronAPI', {
    configurable: true, value: { liveCapture: { getState, getCodingClock } },
  });
  const hook = renderHook(() => useCaptureCodingClock(owner, 'A', 1, 3));
  try {
    await act(async () => { hook.result.current.select(hook.result.current.identity); });
    const read = hook.result.current.getCurrentTime;
    expect(read()).toBe(20);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
      expect(read()).toBe(20.2);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
      expect(read()).toBeNull();
    });
    expect(hook.result.current.last.current).toBe(20.2);
    expect(getState).not.toHaveBeenCalled();
    expect(getCodingClock).toHaveBeenCalledTimes(3);
  } finally {
    hook.unmount();
    vi.useRealTimers();
    if (api) Object.defineProperty(window, 'electronAPI', api);
    else Reflect.deleteProperty(window, 'electronAPI');
  }
});
