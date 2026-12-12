// @vitest-environment jsdom
import { RunningPackageTime } from '../../shared/runningPackageTime';
import { useMediaTimeSync } from '../../components/Player/SingleVideo/hooks/useMediaTimeSync';
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { PackageMediaAngle } from '../../../../types/package/media';
import { usePackagePlaybackClock } from './usePackagePlaybackClock';
import {
  runningLocalPrimaryTime,
  localAnglesReadyAtHold,
  measureDecodedProgress,
  commonProgressBeforeHold,
  isPackageMediaBuffering,
  demandPackagePlaybackRanges,
} from './packagePlaybackReadiness';

vi.mock('./packagePlaybackReadiness', async (importOriginal) => ({
  ...await importOriginal<typeof import('./packagePlaybackReadiness')>(),
  runningLocalPrimaryTime: vi.fn(() => undefined),
  localAnglesReadyAtHold: vi.fn(() => false),
  measureDecodedProgress: vi.fn(() => undefined),
  commonProgressBeforeHold: vi.fn(() => 0),
  isPackageMediaBuffering: vi.fn(() => false),
  demandPackagePlaybackRanges: vi.fn(),
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(runningLocalPrimaryTime).mockReturnValue(undefined);
  vi.mocked(demandPackagePlaybackRanges).mockClear();
  vi.mocked(isPackageMediaBuffering).mockReturnValue(false);
});
it('holds at the captured edge, resumes when media arrives, and honors manual pause', () => {
  let callback: FrameRequestCallback = () => {};
  const request = vi.fn((next: FrameRequestCallback) => {
    callback = next;
    return 1;
  });
  const cancel = vi.fn();
  vi.stubGlobal('requestAnimationFrame', request);
  vi.stubGlobal('cancelAnimationFrame', cancel);
  const setCurrentTime = vi.fn();
  const setIsVideoPlaying = vi.fn();
  const mediaAngles: PackageMediaAngle[] = [
    {
      id: 'one',
      name: 'One',
      sourceKind: 'local',
      clips: [
        {
          id: 'clip',
          sourceKind: 'local',
          source: 'media/clip.mp4',
          timelineStartSeconds: 0,
          durationSeconds: 20,
          gapBeforeSeconds: 0,
        },
      ],
    },
  ];
  const params = {
    mediaAngles,
    syncMode: 'auto' as const,
    isVideoPlaying: true,
    videoPlayBackRate: 1,
    currentTime: 3,
    setCurrentTime,
    setIsVideoPlaying,
    setMaxSec: vi.fn(),
    livePlaybackEnd: 4,
  };
  const hook = renderHook((props) => usePackagePlaybackClock(props), {
    initialProps: params,
  });
  act(() => {
    callback(0);
    callback(2000);
  });
  expect(setCurrentTime).toHaveBeenLastCalledWith(3.9);
  expect(setIsVideoPlaying).not.toHaveBeenCalled();
  hook.rerender({ ...params, currentTime: 3.9, livePlaybackEnd: 8 });
  act(() => {
    callback(3000);
    callback(4000);
  });
  expect(setCurrentTime).toHaveBeenLastCalledWith(5.9);
  request.mockClear();
  hook.rerender({
    ...params,
    currentTime: 4.9,
    livePlaybackEnd: 8,
    isVideoPlaying: false,
  });
  expect(cancel).toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

it('keeps elapsed time across delayed renders but applies an explicit seek and pause', () => {
  let frame: FrameRequestCallback = () => {};
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => {
    frame = next;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const setCurrentTime = vi.fn();
  const params = {
    mediaAngles: [
      {
        id: 'one',
        name: 'One',
        sourceKind: 'local' as const,
        clips: [
          {
            id: 'clip',
            sourceKind: 'local' as const,
            source: 'media/clip.mp4',
            timelineStartSeconds: 0,
            durationSeconds: 60,
            gapBeforeSeconds: 0,
          },
        ],
      },
    ],
    syncMode: 'auto' as const,
    isVideoPlaying: true,
    videoPlayBackRate: 1,
    currentTime: 3,
    setCurrentTime,
    setIsVideoPlaying: vi.fn(),
    setMaxSec: vi.fn(),
  };
  const hook = renderHook((props) => usePackagePlaybackClock(props), {
    initialProps: params,
  });
  act(() => {
    frame(0);
    frame(200);
    frame(400);
  });
  // The 3.2-second render commits after the clock has already reached 3.4.
  vi.mocked(demandPackagePlaybackRanges).mockClear();
  hook.rerender({ ...params, currentTime: 3.2 });
  expect(demandPackagePlaybackRanges).not.toHaveBeenCalled();
  act(() => frame(600));
  expect(setCurrentTime.mock.lastCall?.[0]).toBeCloseTo(3.6);
  act(() => {
    window.dispatchEvent(
      new CustomEvent('video-seek-start', { detail: { time: -2 } }),
    );
    frame(700);
  });
  expect(setCurrentTime.mock.lastCall?.[0]).toBeCloseTo(-1.9);
  act(() => {
    window.dispatchEvent(
      new CustomEvent('video-seek-start', { detail: { time: 20 } }),
    );
    frame(800);
  });
  expect(setCurrentTime).toHaveBeenLastCalledWith(20.1);
  expect(demandPackagePlaybackRanges).toHaveBeenLastCalledWith(
    params.mediaAngles,
    undefined,
    20,
    true,
  );
  vi.mocked(demandPackagePlaybackRanges).mockClear();
  hook.rerender({ ...params, currentTime: 3.6 });
  expect(demandPackagePlaybackRanges).not.toHaveBeenCalled();
  hook.rerender({ ...params, currentTime: 9, isVideoPlaying: false });
  expect(demandPackagePlaybackRanges).toHaveBeenLastCalledWith(
    params.mediaAngles,
    undefined,
    9,
    true,
  );
  hook.rerender({ ...params, currentTime: 9, isVideoPlaying: true });
  act(() => {
    frame(1000);
    frame(1200);
  });
  expect(setCurrentTime).toHaveBeenLastCalledWith(9.2);
  hook.unmount();
});

it('holds the clock through decode waits and seeks without catching up on recovery', () => {
  let frame: FrameRequestCallback = () => {};
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => {
    frame = next;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const setCurrentTime = vi.fn();
  const setIsVideoPlaying = vi.fn();
  const setMaxSec = vi.fn();
  const hook = renderHook(() =>
    usePackagePlaybackClock({
      mediaAngles: [
        {
          id: 'one',
          name: 'One',
          sourceKind: 'local',
          clips: [
            {
              id: 'clip',
              sourceKind: 'local',
              source: 'media/long.mp4',
              timelineStartSeconds: 0,
              durationSeconds: 9000,
              gapBeforeSeconds: 0,
            },
          ],
        },
      ],
      syncMode: 'auto',
      isVideoPlaying: true,
      videoPlayBackRate: 1,
      currentTime: 4500,
      setCurrentTime,
      setIsVideoPlaying,
      setMaxSec,
    }),
  );
  act(() => {
    frame(0);
    frame(100);
  });
  expect(setCurrentTime).toHaveBeenLastCalledWith(4500.1);
  vi.mocked(isPackageMediaBuffering).mockReturnValue(true);
  setCurrentTime.mockClear();
  act(() => {
    frame(200);
    frame(2200);
  });
  expect(setCurrentTime).not.toHaveBeenCalled();
  expect(hook.result.current.holdPlayback).toBe(true);
  expect(hook.result.current.confirmPlaybackHold()).toBe(true);
  vi.mocked(isPackageMediaBuffering).mockReturnValue(false);
  act(() => {
    frame(2300);
    frame(2400);
  });
  expect(setCurrentTime.mock.lastCall?.[0]).toBeCloseTo(4500.2);
  expect(hook.result.current.holdPlayback).toBe(false);
  vi.mocked(isPackageMediaBuffering).mockReturnValue(true);
  act(() => {
    window.dispatchEvent(
      new CustomEvent('video-seek-start', { detail: { time: 7000 } }),
    );
    frame(2500);
    frame(4500);
  });
  vi.mocked(isPackageMediaBuffering).mockReturnValue(false);
  act(() => {
    frame(4600);
    frame(4700);
  });
  expect(setCurrentTime).toHaveBeenLastCalledWith(7000.1);
  // Both decoders advanced before the next animation frame observed buffering.
  vi.mocked(commonProgressBeforeHold).mockClear().mockReturnValueOnce(0.2);
  vi.mocked(isPackageMediaBuffering).mockReturnValue(true);
  setCurrentTime.mockClear();
  act(() => {
    frame(5000);
    frame(6000);
  });
  expect(commonProgressBeforeHold).toHaveBeenCalledTimes(1);
  expect(commonProgressBeforeHold).toHaveBeenCalledWith(
    expect.any(Array),
    undefined,
    7000.1,
    0.3,
  );
  expect(setCurrentTime).toHaveBeenCalledTimes(1);
  expect(setCurrentTime.mock.lastCall?.[0]).toBeCloseTo(7000.3);
  vi.mocked(localAnglesReadyAtHold).mockReturnValueOnce(true);
  act(() => { expect(hook.result.current.confirmPlaybackHold()).toBe(false); });
  expect(hook.result.current.holdPlayback).toBe(false);
  vi.mocked(isPackageMediaBuffering).mockReturnValue(false);
  act(() => {
    frame(6100);
    frame(6200);
  });
  expect(setCurrentTime.mock.lastCall?.[0]).toBeCloseTo(7000.4);
  hook.unmount();
});

it('samples the running angle at decoder time and invalidates that sample on a hold, source change or seek', () => {
  let frame: FrameRequestCallback = () => {};
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => {
    frame = next;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const now = vi.spyOn(performance, 'now').mockReturnValue(267.205);
  const mediaAngles: PackageMediaAngle[] = [
    '/primary.mp4',
    '/secondary.mp4',
  ].map((source) => ({
    id: source,
    name: source,
    sourceKind: 'local',
    clips: [
      {
        id: source,
        source,
        sourceKind: 'local',
        timelineStartSeconds: 0,
        durationSeconds: 10,
        gapBeforeSeconds: 0,
      },
    ],
  }));
  const params = {
    mediaAngles,
    syncMode: 'auto' as const,
    syncData: { syncOffset: 1.25, isAnalyzed: true },
    isVideoPlaying: true,
    videoPlayBackRate: 1,
    currentTime: 4.6987,
    setCurrentTime: vi.fn(),
    setIsVideoPlaying: vi.fn(),
    setMaxSec: vi.fn(),
  };
  const hook = renderHook((props) => usePackagePlaybackClock(props), {
    initialProps: params,
  });
  try {
    act(() => {
      frame(0);
      frame(100);
    });
    const sample = hook.result.current.readRunningTime;
    expect(sample('video_0', 'file:///primary.mp4')?.committed).toBeCloseTo(
      4.7987,
    );
    expect(sample('video_0', 'file:///primary.mp4')?.projected).toBeCloseTo(
      4.965905,
    );
    expect(sample('video_1', 'file:///secondary.mp4')?.projected).toBeCloseTo(
      6.215905,
    );
    expect(sample('video_0', 'file:///old.mp4')).toBeUndefined();
    vi.mocked(isPackageMediaBuffering).mockReturnValue(true);
    expect(sample('video_0', 'file:///primary.mp4')).toBeUndefined();
    vi.mocked(isPackageMediaBuffering).mockReturnValue(false);
    now.mockReturnValue(6100);
    expect(sample('video_0', 'file:///primary.mp4')).toBeUndefined();
    // A delayed frame cannot synthesize 168 ms of media and reposition the primary.
    now.mockReturnValue(500);
    vi.mocked(runningLocalPrimaryTime).mockReturnValue(4.801807);
    act(() => frame(273));
    expect(params.setCurrentTime.mock.lastCall?.[0]).toBeCloseTo(4.801807);
    expect(sample('video_0', 'file:///primary.mp4')?.projected).toBeCloseTo(4.801807);
    expect(sample('video_1', 'file:///secondary.mp4')?.projected).toBeCloseTo(6.051807);
    vi.mocked(runningLocalPrimaryTime).mockReturnValue(undefined);
    act(() =>
      window.dispatchEvent(
        new CustomEvent('video-seek-start', { detail: { time: 2 } }),
      ),
    );
    expect(sample('video_0', 'file:///primary.mp4')).toBeUndefined();
  } finally {
    now.mockRestore();
    hook.unmount();
  }
});

it('waits for decoded startup progress before the first frame and ignores a superseding seek', () => {
  let frame: FrameRequestCallback = () => {};
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const timer = vi.spyOn(performance, 'now').mockReturnValue(1000);
  const mediaAngles: PackageMediaAngle[] = ['a', 'b'].map((id) => ({
    id,
    name: id,
    sourceKind: 'local',
    clips: [
      {
        id,
        source: '/' + id + '.mp4',
        sourceKind: 'local',
        timelineStartSeconds: 0,
        durationSeconds: 30,
        gapBeforeSeconds: 0,
      },
    ],
  }));
  const params = {
    mediaAngles,
    syncMode: 'auto' as const,
    isVideoPlaying: true,
    videoPlayBackRate: 1,
    currentTime: 4,
    setCurrentTime: vi.fn(),
    setIsVideoPlaying: vi.fn(),
    setMaxSec: vi.fn(),
  };
  const hook = renderHook((props) => usePackagePlaybackClock(props), {
    initialProps: params,
  });
  try {
    vi.mocked(measureDecodedProgress)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.41);
    act(() => { frame(1100); frame(1200); });
    expect(params.setCurrentTime).not.toHaveBeenCalled();
    act(() => frame(1540));
    expect(measureDecodedProgress).toHaveBeenCalledWith(
      mediaAngles,
      undefined,
      4,
      0.54,
      'starting',
    );
    expect(params.setCurrentTime).toHaveBeenLastCalledWith(4.41);
    timer.mockReturnValue(1700);
    expect(hook.result.current.readRunningTime('video_0', 'file:///a.mp4')?.projected).toBeCloseTo(4.57);
    act(() => frame(1640));
    expect(params.setCurrentTime).toHaveBeenLastCalledWith(4.51);
    hook.rerender({ ...params, isVideoPlaying: false });
    hook.rerender(params);
    vi.mocked(measureDecodedProgress).mockClear();
    params.setCurrentTime.mockClear();
    act(() => {
      window.dispatchEvent(
        new CustomEvent('video-seek-start', { detail: { time: 2 } }),
      );
      frame(1540);
    });
    expect(measureDecodedProgress).not.toHaveBeenCalled();
    expect(params.setCurrentTime).not.toHaveBeenCalled();
  } finally {
    hook.unmount();
    timer.mockRestore();
  }
});

it('keeps the decoded single local master available as fast-forward returns to normal', () => {
  let frame: FrameRequestCallback = () => {};
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => {
    frame = next;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const mediaAngles: PackageMediaAngle[] = [{
    id: 'a', name: 'a', sourceKind: 'local', clips: [{
      id: 'clip', sourceKind: 'local', source: '/a.mp4', timelineStartSeconds: 0,
      durationSeconds: 36, gapBeforeSeconds: 0,
    }],
  }];
  const params = { mediaAngles, syncMode: 'auto' as const, isVideoPlaying: true,
    videoPlayBackRate: 6, currentTime: 15, setCurrentTime: vi.fn(),
    setIsVideoPlaying: vi.fn(), setMaxSec: vi.fn() };
  const hook = renderHook((props) => usePackagePlaybackClock(props), { initialProps: params });
  try {
    vi.mocked(runningLocalPrimaryTime).mockReturnValue(15.333333);
    act(() => { frame(100); frame(120); });
    const read = () => hook.result.current.readRunningTime('video_0', 'file:///a.mp4')?.projected;
    expect(read()).toBe(15.333333);
    hook.rerender({ ...params, videoPlayBackRate: 1 });
    vi.mocked(runningLocalPrimaryTime).mockReturnValue(15.508651);
    expect(read()).toBe(15.508651);
    act(() => window.dispatchEvent(new CustomEvent('video-seek-start', { detail: { time: 2 } })));
    expect(read()).toBeUndefined();
  } finally { hook.unmount(); }
});

it('projects a running capture in continuous MSE time across saved fragments but never across a real gap or the live limit', () => {
  let frame: FrameRequestCallback = () => {};
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => {
    frame = next;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const timer = vi.spyOn(performance, 'now').mockReturnValue(1250);
  const angle: PackageMediaAngle = {
    id: 'camera',
    name: 'A',
    sourceKind: 'local',
    playbackFormat: 'fragmented-mp4',
    clips: [0, 2, 4, 8].map((start) => ({
      id: String(start),
      source: 'segment-' + start + '.mp4',
      sourceKind: 'local',
      timelineStartSeconds: start,
      durationSeconds: 2,
      gapBeforeSeconds: start === 8 ? 2 : 0,
    })),
  };
  const params = {
    mediaAngles: [angle],
    syncMode: 'auto' as const,
    isVideoPlaying: true,
    videoPlayBackRate: 1,
    currentTime: 3.8,
    setCurrentTime: vi.fn(),
    setIsVideoPlaying: vi.fn(),
    setMaxSec: vi.fn(),
    livePlaybackEnd: 10,
  };
  const hook = renderHook((props) => usePackagePlaybackClock(props), {
    initialProps: params,
  });
  try {
    const sample = () =>
      hook.result.current.readRunningTime('video_0', 'blob:camera');
    act(() => {
      frame(900);
      frame(1000);
    });
    let position = 3.8;
    const seek = vi.fn();
    const player = {
      current: {
        currentSrc: () => 'blob:camera',
        currentTime: (value?: number) => {
          if (value !== undefined) seek(value);
          return position;
        },
        seeking: () => false,
        on: vi.fn(),
        off: vi.fn(),
      },
    };
    const transport = renderHook(
      ({ target }) =>
        useMediaTimeSync(player, true, target, true, 1, 'video_0'),
      {
        initialProps: { target: position },
        wrapper: ({ children }) => (
          <RunningPackageTime.Provider
            value={hook.result.current.readRunningTime}
          >
            {children}
          </RunningPackageTime.Provider>
        ),
      },
    );
    try {
      position = 4.15;
      transport.rerender({ target: 3.9 });
      expect(seek).not.toHaveBeenCalled();
      position = 3.1;
      transport.rerender({ target: 3.91 });
      expect(seek.mock.calls).toEqual([[3.9]]);
    } finally {
      transport.unmount();
    }
    expect(sample()?.committed).toBeCloseTo(3.9);
    expect(sample()?.projected).toBeCloseTo(4.15);
    expect(
      hook.result.current.readRunningTime('video_0', 'file:///segment-2.mp4'),
    ).toBeUndefined();
    hook.rerender({ ...params, livePlaybackEnd: 4 });
    expect(sample()?.projected).toBeCloseTo(3.9);
    hook.rerender(params);
    act(() => frame(3000));
    timer.mockReturnValue(3250);
    expect(sample()).toBeUndefined();
    act(() =>
      window.dispatchEvent(
        new CustomEvent('video-seek-start', { detail: { time: 2 } }),
      ),
    );
    expect(sample()).toBeUndefined();
  } finally {
    hook.unmount();
    timer.mockRestore();
  }
});
