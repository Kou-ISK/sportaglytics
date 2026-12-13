// @vitest-environment jsdom
import { liveDecoderTime } from './liveDecoderTime';
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { getVideoJsPlayer } from '../../shared/videojs/videoJsAdapter';
import { usePackagePlaybackClock } from './usePackagePlaybackClock';
import type { PackageMediaAngle } from '../../../../types/package/media';

vi.mock('../../shared/videojs/videoJsAdapter', () => ({
  getVideoJsPlayer: vi.fn(),
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const camera: PackageMediaAngle = {
  id: 'camera',
  name: 'camera',
  sourceKind: 'local',
  playbackFormat: 'fragmented-mp4',
  clips: [0, 2, 4, 8].map((start) => ({
    id: String(start),
    source: 'part' + start,
    sourceKind: 'local',
    timelineStartSeconds: start,
    durationSeconds: 2,
    gapBeforeSeconds: 0,
  })),
};
it('keeps a live coding clock with an advancing primary without granting a stalled or pre-seek decoder control', () => {
  let tick: FrameRequestCallback = () => {};
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
    tick = f;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const root = document.createElement('div');
  const video = document.createElement('video');
  root.append(video);
  vi.mocked(getVideoJsPlayer).mockReturnValue({ el: () => root });
  Object.defineProperties(video, {
    currentSrc: { value: 'blob:live' },
    paused: { value: false },
    readyState: { value: 4 },
  });
  video.currentTime = 1;
  const setCurrentTime = vi.fn();
  const clock = renderHook(() =>
    usePackagePlaybackClock({
      mediaAngles: [camera],
      syncMode: 'auto',
      isVideoPlaying: true,
      videoPlayBackRate: 1,
      currentTime: 1,
      livePlaybackEnd: 10,
      setCurrentTime,
      setMaxSec: vi.fn(),
      setIsVideoPlaying: vi.fn(),
    }),
  );
  const position = () => setCurrentTime.mock.lastCall?.[0];
  try {
    act(() => tick(0));
    for (let step = 1; step <= 100; step++) {
      video.currentTime = 1 + step * 0.0182;
      act(() => tick(20 * step));
    }
    expect(position()).toBeCloseTo(2.82);
    act(() => tick(2200));
    expect(position()).toBeCloseTo(3.02);
    act(() =>
      window.dispatchEvent(
        new CustomEvent('video-seek-start', { detail: { time: 4 } }),
      ),
    );
    video.currentTime = 2.85;
    act(() => tick(2220));
    expect(position()).toBeCloseTo(4.02);
    act(() =>
      window.dispatchEvent(
        new CustomEvent('video-seek-start', { detail: { time: 6.2 } }),
      ),
    );
    video.currentTime = 6.21;
    act(() => tick(2320));
    expect(position()).toBeCloseTo(6.3);
  } finally {
    clock.unmount();
  }
});

it('ignores out-of-range positions, starved data, seek transitions and file fallback', () => {
  const root = document.createElement('div');
  const video = document.createElement('video');
  root.append(video);
  vi.mocked(getVideoJsPlayer).mockReturnValue({ el: () => root });
  Object.defineProperties(video, {
    currentSrc: { value: 'blob:live', configurable: true },
    paused: { value: false },
    readyState: { value: 4, configurable: true },
    seeking: { value: false, configurable: true },
  });
  const read = () => liveDecoderTime(camera, 1.99, 0.05, 1.98);
  video.currentTime = 2.01;
  expect(read()?.progress).toBeCloseTo(0.02);
  video.currentTime = 1.8;
  expect(read()).toBeUndefined();
  video.currentTime = 2.01;
  Object.defineProperty(video, 'readyState', { value: 2 });
  expect(read()).toBeUndefined();
  Object.defineProperty(video, 'readyState', { value: 4 });
  Object.defineProperty(video, 'seeking', { value: true });
  expect(read()).toBeUndefined();
  Object.defineProperty(video, 'seeking', { value: false });
  Object.defineProperty(video, 'currentSrc', { value: 'file:///camera.mp4' });
  expect(read()).toBeUndefined();
});
