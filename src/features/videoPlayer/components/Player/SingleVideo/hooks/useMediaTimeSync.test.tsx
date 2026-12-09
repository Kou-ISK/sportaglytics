/* @vitest-environment jsdom */
import { RunningPackageTime } from '../../../../shared/runningPackageTime';
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { isRecentLocalDriftSeek } from '../../../../../../shared/media/localDriftSeek';
import { useMediaTimeSync } from './useMediaTimeSync';
import { claimNativePlayback } from '../../../../shared/nativePlayback/playbackAuthority';

const fixture = () => {
  let time = 0;
  let seeking = false;
  const listeners = new Map<string, () => void>();
  const seek = vi.fn();
  const ref = {
    current: {
      currentTime: (value?: number): number => {
        if (value !== undefined) {
          seek(value);
          time = value;
          seeking = true;
        }
        return time;
      },
      seeking: () => seeking,
      on: (event: string, listener: () => void) =>
        listeners.set(event, listener),
      off: (event: string) => listeners.delete(event),
    },
  };
  return {
    ref,
    seek,
    listeners,
    settle: (actualTime?: number) => {
      if (actualTime !== undefined) time = actualTime;
      seeking = false;
      listeners.get('seeked')?.();
    },
    advance: (value: number) => {
      time = value;
    },
  };
};

it('ignores a captured HTML seek completion while native owns the clock', () => {
  const player = fixture();
  const hook = renderHook(
    ({ time }) => useMediaTimeSync(player.ref, true, time, false),
    { initialProps: { time: 1 } },
  );
  const oldCanPlay = player.listeners.get('canplay');
  let release!: () => void;
  act(() => {
    release = claimNativePlayback();
  });
  hook.rerender({ time: 4 });
  act(() => {
    player.settle();
    oldCanPlay?.();
  });
  expect(player.seek.mock.calls).toEqual([[1]]);
  hook.unmount();
  act(() => release());
});

it('finishes a paused drag at the latest target without interrupting each decode', () => {
  const player = fixture();
  const { rerender, unmount } = renderHook(
    ({ time }) => useMediaTimeSync(player.ref, true, time, false),
    { initialProps: { time: 1 } },
  );
  rerender({ time: 2 });
  rerender({ time: 3 });
  expect(player.seek.mock.calls).toEqual([[1]]);
  act(player.settle);
  expect(player.seek.mock.calls).toEqual([[1], [3]]);
  unmount();
  expect(player.listeners.size).toBe(0);
});

it('coalesces real seek-start events while a complete local file is already decoding', () => {
  const player = fixture();
  const ref = {
    current: {
      ...player.ref.current,
      currentSrc: () => 'file:///synthetic.mp4',
      duration: () => 100,
      seekable: () => ({ length: 1, start: () => 0, end: () => 100 }),
    },
  };
  const hook = renderHook(
    ({ time }) => useMediaTimeSync(ref, true, time, false),
    { initialProps: { time: 1 } },
  );
  for (const time of [2, 3, 4]) {
    act(() => window.dispatchEvent(new Event('video-seek-start')));
    hook.rerender({ time });
  }
  expect(player.seek.mock.calls).toEqual([[1]]);
  act(player.settle);
  expect(player.seek.mock.calls).toEqual([[1], [4]]);
  act(player.settle);
  expect(player.seek).toHaveBeenCalledTimes(2);
  hook.unmount();
});

it('still replaces an evicted seek even when the current source has a finite local URL', () => {
  const player = fixture();
  const ref = {
    current: {
      ...player.ref.current,
      currentSrc: () => 'file:///synthetic.mp4',
      duration: () => 100,
      seekable: () => ({ length: 1, start: () => 50, end: () => 100 }),
    },
  };
  const hook = renderHook(
    ({ time }) => useMediaTimeSync(ref, true, time, false),
    { initialProps: { time: 1 } },
  );
  act(() => window.dispatchEvent(new Event('video-seek-start')));
  hook.rerender({ time: 60 });
  expect(player.seek.mock.calls).toEqual([[1], [60]]);
  hook.unmount();
});

it('keeps a queued explicit seek precise during playback', () => {
  const player = fixture();
  const ref = {
    current: {
      ...player.ref.current,
      currentSrc: () => 'file:///synthetic.mp4',
      duration: () => 100,
      seekable: () => ({ length: 1, start: () => 0, end: () => 100 }),
    },
  };
  const hook = renderHook(
    ({ time }) => useMediaTimeSync(ref, true, time, true),
    { initialProps: { time: 1 } },
  );
  act(() => window.dispatchEvent(new Event('video-seek-start')));
  hook.rerender({ time: 1.1 });
  expect(player.seek.mock.calls).toEqual([[1]]);
  act(player.settle);
  expect(player.seek.mock.calls).toEqual([[1], [1.1]]);
  hook.unmount();
});

it('does not let a queued local seek block a source reload or gap reentry', () => {
  const player = fixture();
  const ref = {
    current: {
      ...player.ref.current,
      currentSrc: () => 'file:///synthetic.mp4',
      duration: () => 100,
      seekable: () => ({ length: 1, start: () => 0, end: () => 100 }),
    },
  };
  const initialProps: { time: number | undefined } = { time: 1 };
  const hook = renderHook(
    ({ time }) => useMediaTimeSync(ref, true, time, false),
    { initialProps },
  );
  act(() => window.dispatchEvent(new Event('video-seek-start')));
  hook.rerender({ time: 2 });
  act(() => player.listeners.get('loadeddata')?.());
  expect(player.seek.mock.calls).toEqual([[1], [2]]);
  act(() => window.dispatchEvent(new Event('video-seek-start')));
  hook.rerender({ time: 3 });
  hook.rerender({ time: undefined });
  hook.rerender({ time: 4 });
  expect(player.seek.mock.calls).toEqual([[1], [2], [4]]);
  hook.unmount();
});

it('lets native 6x playback advance and applies an explicit seek precisely', () => {
  const player = fixture();
  const { rerender } = renderHook(
    ({ time, playing }) => useMediaTimeSync(player.ref, true, time, playing, 6),
    { initialProps: { time: 0, playing: true } },
  );
  for (let index = 1; index <= 60; index++) {
    player.advance(index * 0.1 - 0.3);
    rerender({ time: index * 0.1, playing: true });
  }
  expect(player.seek).not.toHaveBeenCalled();
  act(() => window.dispatchEvent(new Event('video-seek-start')));
  rerender({ time: 8, playing: true });
  expect(player.seek).toHaveBeenLastCalledWith(8);
  // Key release pauses at the latest package time after the pending seek completes.
  rerender({ time: 8.1, playing: false });
  act(player.settle);
  expect(player.seek).toHaveBeenLastCalledWith(8.1);
});

it('restores the requested frame if decoding resets an initial seek', () => {
  const player = fixture();
  renderHook(() => useMediaTimeSync(player.ref, true, 5, false));
  act(player.settle);
  player.advance(0);
  act(() => player.listeners.get('loadeddata')?.());
  expect(player.seek.mock.calls).toEqual([[5], [5]]);
});

it('does not repeatedly seek a paused target that the decoder clamps to its first frame', () => {
  const player = fixture();
  player.advance(5);
  renderHook(() => useMediaTimeSync(player.ref, true, 0, false));
  for (let index = 0; index < 10; index++) {
    act(() => player.settle(5));
    act(() => player.listeners.get('canplay')?.());
  }
  expect(player.seek.mock.calls).toEqual([[0]]);
});

it('allows a new paused request after visiting an already settled time or reloading', () => {
  const player = fixture();
  player.advance(5);
  const { rerender } = renderHook(
    ({ time, ready }) => useMediaTimeSync(player.ref, ready, time, false),
    { initialProps: { time: 0, ready: true } },
  );
  act(() => player.settle(5));
  rerender({ time: 5, ready: true });
  rerender({ time: 0, ready: true });
  expect(player.seek.mock.calls).toEqual([[0], [0]]);
  act(() => player.settle(5));
  rerender({ time: 0, ready: false });
  rerender({ time: 0, ready: true });
  expect(player.seek.mock.calls).toEqual([[0], [0], [0]]);
});

it('corrects tolerated playback drift precisely when pausing at the same target', () => {
  const player = fixture();
  const { rerender } = renderHook(
    ({ playing }) => useMediaTimeSync(player.ref, true, 5, playing),
    { initialProps: { playing: true } },
  );
  act(() => player.settle(5.1));
  expect(player.seek.mock.calls).toEqual([[5]]);
  rerender({ playing: false });
  expect(player.seek.mock.calls).toEqual([[5], [5]]);
});

it('retries an explicit paused seek without restarting a seeked loop', () => {
  const player = fixture();
  player.advance(5);
  renderHook(() => useMediaTimeSync(player.ref, true, 0, false));
  act(() => player.settle(5));
  act(() => window.dispatchEvent(new Event('video-seek-start')));
  act(() => player.listeners.get('canplay')?.());
  act(() => player.settle(5));
  expect(player.seek.mock.calls).toEqual([[0], [0]]);
});

it('restores a successfully settled paused target after a source resets its clock', () => {
  const player = fixture();
  renderHook(() => useMediaTimeSync(player.ref, true, 1.5, false));
  act(player.settle);
  // Video.js can restore the source start after the initial seek has completed.
  act(() => player.settle(0));
  expect(player.seek.mock.calls).toEqual([[1.5], [1.5]]);
});

it('replaces an explicit seek whose old target was evicted by the capture buffer', () => {
  const player = fixture();
  const { rerender } = renderHook(
    ({ time }) => useMediaTimeSync(player.ref, true, time, false),
    { initialProps: { time: 1 } },
  );
  // No seeked event can arrive for the old target after its buffer was removed.
  act(() => window.dispatchEvent(new Event('video-seek-start')));
  rerender({ time: 60 });
  expect(player.seek.mock.calls).toEqual([[1], [60]]);
  act(player.settle);
  expect(player.seek).toHaveBeenCalledTimes(2);
});

it('does not seek inside a gap and replaces an unfinished seek on reentry', () => {
  const player = fixture();
  const initialProps: { time: number | undefined } = { time: 1 };
  const { rerender } = renderHook(
    ({ time }: { time: number | undefined }) =>
      useMediaTimeSync(player.ref, true, time, true),
    { initialProps },
  );
  // The old seek cannot settle after its data is evicted.
  rerender({ time: undefined });
  act(() => player.listeners.get('canplay')?.());
  expect(player.seek.mock.calls).toEqual([[1]]);
  rerender({ time: 4 });
  expect(player.seek.mock.calls).toEqual([[1], [4]]);
  act(player.settle);
  expect(player.seek).toHaveBeenCalledTimes(2);
});

it('sends a sub-15ms reverse request while keeping the normal paused tolerance', () => {
  const player = fixture();
  player.advance(10);
  const hook = renderHook(
    ({ time }) => useMediaTimeSync(player.ref, true, time, false),
    { initialProps: { time: 10 } },
  );
  act(() =>
    window.dispatchEvent(
      new CustomEvent('video-seek-start', {
        detail: { time: 9.99, seekMode: 'exact', reverse: true },
      }),
    ),
  );
  hook.rerender({ time: 9.99 });
  expect(player.seek.mock.calls).toEqual([[9.99]]);
  hook.unmount();
});

it('does not correct a matching painted frame, but an explicit seek invalidates that protection', async () => {
  const { waitForVideoPresentation } =
    await import('../../../../../../shared/media/waitForVideoPresentation');
  let callback: VideoFrameRequestCallback = () => {};
  const frames = new Map<number, FrameRequestCallback>();
  let serial = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.set(++serial, cb);
    return serial;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  const video = document.createElement('video');
  const container = document.createElement('div');
  container.append(video);
  Object.defineProperty(video, 'currentSrc', {
    value: 'file:///synthetic.mp4',
  });
  Object.defineProperty(video, 'readyState', { value: 4 });
  video.requestVideoFrameCallback = vi.fn((cb) => {
    callback = cb;
    return ++serial;
  });
  video.cancelVideoFrameCallback = vi.fn();
  const pending = waitForVideoPresentation(
    [{ video, source: video.currentSrc, time: 9.96, offset: 0 }],
    new AbortController().signal,
    () => {
      video.currentTime = 9.96;
    },
  );
  callback(0, {
    mediaTime: 9.944,
    expectedDisplayTime: 0,
    presentationTime: 0,
    presentedFrames: 1,
    width: 1,
    height: 1,
  });
  for (let i = 0; i < 2; i++) {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((cb) => cb(0));
  }
  await pending;
  const player = fixture();
  player.advance(9.96);
  const ref = { current: { ...player.ref.current, el: () => container } };
  const hook = renderHook(
    ({ time }) => useMediaTimeSync(ref, true, time, false),
    { initialProps: { time: 9.96 } },
  );
  hook.rerender({ time: 9.944 });
  expect(player.seek).not.toHaveBeenCalled();
  act(() => window.dispatchEvent(new Event('video-seek-start')));
  act(() => player.listeners.get('canplay')?.());
  expect(player.seek).toHaveBeenCalledWith(9.944);
  hook.unmount();
  vi.unstubAllGlobals();
});

it('marks a buffered playing correction but clears it before an explicit seek', () => {
  const source = 'file:///local-secondary.mp4';
  const root = document.createElement('div');
  const video = document.createElement('video');
  root.append(video);
  Object.defineProperties(video, {
    currentSrc: { value: source },
    currentTime: { value: 4.83 },
    paused: { value: false },
    readyState: { value: 4 },
    buffered: { value: { length: 1, start: () => 0, end: () => 20 } },
  });
  const player = fixture();
  player.advance(4.83);
  const ref = { current: { ...player.ref.current, el: () => root } };
  const hook = renderHook(
    ({ time }) => useMediaTimeSync(ref, true, time, true),
    { initialProps: { time: 4.83 } },
  );
  expect(isRecentLocalDriftSeek(video, source, 4.83)).toBe(false);
  hook.rerender({ time: 5 });
  expect(player.seek.mock.calls).toEqual([[5]]);
  expect(isRecentLocalDriftSeek(video, source, 5)).toBe(true);
  act(() => window.dispatchEvent(new CustomEvent('video-seek-start')));
  expect(isRecentLocalDriftSeek(video, source, 5)).toBe(false);
  hook.unmount();
});

it('rechecks a delayed running target before rewinding a decoded angle but still corrects real drift and explicit seeks', () => {
  const player = fixture();
  player.advance(4.7);
  const ref = {
    current: { ...player.ref.current, currentSrc: () => 'file:///primary.mp4' },
  };
  const readTime = vi.fn(() => ({ committed: 4.7987, projected: 4.965905 }));
  const hook = renderHook(
    ({ target }) => useMediaTimeSync(ref, true, target, true, 1, 'video_0'),
    {
      initialProps: { target: 4.7 },
      wrapper: ({ children }) => (
        <RunningPackageTime.Provider value={readTime}>
          {children}
        </RunningPackageTime.Provider>
      ),
    },
  );
  player.advance(4.965905);
  hook.rerender({ target: 4.7987 });
  expect(player.seek).not.toHaveBeenCalled();
  expect(readTime).toHaveBeenCalledWith('video_0', 'file:///primary.mp4');
  player.advance(4.2);
  hook.rerender({ target: 4.81 });
  expect(player.seek.mock.calls).toEqual([[4.7987]]);
  act(() => {
    player.settle();
    window.dispatchEvent(
      new CustomEvent('video-seek-start', { detail: { time: 2 } }),
    );
  });
  hook.rerender({ target: 2 });
  expect(player.seek.mock.calls).toEqual([[4.7987], [2]]);
  hook.unmount();
});

it('closes a small measured secondary lag without seeking and restores the normal rate', () => {
  const player = fixture();
  const source = 'file:///secondary.mp4';
  const root = document.createElement('div');
  const video = document.createElement('video');
  video.muted = true;
  root.append(video);
  let position = 5.8;
  let bufferedEnd = 20;
  Object.defineProperties(video, {
    currentSrc: { value: source },
    currentTime: { get: () => position },
    paused: { value: false },
    readyState: { value: 4 },
    buffered: { value: { length: 1, start: () => 0, end: () => bufferedEnd } },
  });
  player.advance(position);
  const ref = {
    current: {
      ...player.ref.current,
      el: () => root,
      currentSrc: () => source,
    },
  };
  let projected = position;
  const readClock = () => ({ committed: projected, projected });
  const hook = renderHook(
    ({ time, id, rate }) => useMediaTimeSync(ref, true, time, true, rate, id),
    {
      initialProps: { time: position, id: 'video_1', rate: 1 },
      wrapper: ({ children }) => (
        <RunningPackageTime.Provider value={readClock}>
          {children}
        </RunningPackageTime.Provider>
      ),
    },
  );
  const tick = (at: number, target: number, id = 'video_1', rate = 1) => {
    position = at;
    projected = target;
    player.advance(at);
    hook.rerender({ time: target, id, rate });
  };
  tick(5.987333, 6.313075);
  expect(video.playbackRate).toBeGreaterThan(1);
  expect(player.seek).not.toHaveBeenCalled();
  tick(6.009119, 6.205903);
  expect(video.playbackRate).toBeGreaterThan(1);
  expect(player.seek).not.toHaveBeenCalled();
  const clock = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 300);
  try {
    // The Mac probe advanced 0.44 s over 0.67 s at requested rate 1.125.
    tick(6.20, 6.61);
    expect(video.playbackRate).toBeGreaterThan(1.125);
    expect(video.playbackRate).toBeLessThanOrEqual(2);
    expect(player.seek).not.toHaveBeenCalled();
  } finally {
    clock.mockRestore();
  }
  tick(6.6, 6.7);
  expect(video.playbackRate).toBeGreaterThan(1);
  tick(7, 7.02);
  expect(video.playbackRate).toBe(1);
  tick(7.05, 7.25);
  expect(video.playbackRate).toBeGreaterThan(1);
  tick(7.15, 7.16, 'video_1', 1.5);
  expect(video.playbackRate).toBe(1.5);
  video.playbackRate = 1;
  tick(7.3, 7.5);
  video.muted = false;
  act(() => player.listeners.get('volumechange')?.());
  expect(video.playbackRate).toBe(1);
  video.muted = true;
  tick(7.7, 7.9);
  const future = vi
    .spyOn(performance, 'now')
    .mockReturnValue(performance.now() + 4100);
  try {
    tick(7.8, 8.0);
    expect(video.playbackRate).toBe(1);
    expect(player.seek).toHaveBeenLastCalledWith(8.0);
  } finally {
    future.mockRestore();
  }
  act(() => player.settle());
  tick(8, 8.2);
  act(() => window.dispatchEvent(new Event('video-seek-start')));
  expect(video.playbackRate).toBe(1);
  tick(8, 5);
  expect(player.seek).toHaveBeenLastCalledWith(5);
  act(() => player.settle());
  hook.unmount();
  expect(video.playbackRate).toBe(1);

  // A missing target range must use the original seek/hold path.
  bufferedEnd = 6;
  position = 6;
  player.advance(6);
  projected = 6.2;
  const other = renderHook(
    ({ time }) => useMediaTimeSync(ref, true, time, true, 1, 'video_1'),
    {
      initialProps: { time: 6 },
      wrapper: ({ children }) => (
        <RunningPackageTime.Provider value={readClock}>
          {children}
        </RunningPackageTime.Provider>
      ),
    },
  );
  other.rerender({ time: 6.2 });
  expect(player.seek).toHaveBeenLastCalledWith(6.2);
  expect(video.playbackRate).toBe(1);
  other.unmount();
});
