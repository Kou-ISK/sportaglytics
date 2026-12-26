// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { PackageMediaAngle } from '../../../../types/package/media';
import { useMediaTimeSync } from '../../components/Player/SingleVideo/hooks/useMediaTimeSync';
import { RunningPackageTime } from '../../shared/runningPackageTime';
import { getVideoJsPlayer } from '../../shared/videojs/videoJsAdapter';
import { isPackageMediaBuffering } from './packagePlaybackReadiness';
import { usePackagePlaybackClock } from './usePackagePlaybackClock';

vi.mock('../../shared/videojs/videoJsAdapter', () => ({ getVideoJsPlayer: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const offset = 1.25;
const committed = 6.319333;
const before = 6.0117;
const ranges = (end: number) => ({ length: 1, start: () => 0, end: () => end });

function decoder(name: string, initial: number) {
  const el = document.createElement('div');
  const video = document.createElement('video');
  el.append(video);
  const state = { seeking: false, bufferedEnd: 32 };
  const writes: number[] = [];
  video.currentTime = initial;
  Object.defineProperties(video, {
    currentSrc: { value: 'file:///' + name + '.mp4' },
    paused: { value: false },
    seeking: { get: () => state.seeking },
    readyState: { get: () => state.seeking ? 1 : 4 },
    buffered: { get: () => ranges(state.bufferedEnd) },
  });
  const current = {
    el: () => el,
    currentSrc: () => video.currentSrc,
    duration: () => 32,
    seekable: () => ranges(32),
    seeking: () => state.seeking,
    on: vi.fn(),
    off: vi.fn(),
    currentTime(value?: number) {
      if (value !== undefined) {
        writes.push(value);
        video.currentTime = value;
        state.seeking = true;
      }
      return video.currentTime;
    },
  };
  return { current, video, state, writes };
}

function alignedPair() {
  const primary = decoder('primary', 4.7);
  const secondary = decoder('secondary', 5.95);
  vi.mocked(getVideoJsPlayer).mockImplementation(id =>
    id === 'video_0' ? primary.current : secondary.current);
  const now = vi.spyOn(performance, 'now').mockReturnValue(0);
  let frame: FrameRequestCallback = () => {};
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => {
    frame = next;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const mediaAngles: PackageMediaAngle[] = ['primary', 'secondary'].map(id => ({
    id, name: id, sourceKind: 'local',
    clips: [{
      id, sourceKind: 'local', source: '/' + id + '.mp4',
      timelineStartSeconds: 0, durationSeconds: 32, gapBeforeSeconds: 0,
    }],
  }));
  const syncData = { syncOffset: offset, isAnalyzed: true };
  const params = {
    mediaAngles, syncData, currentTime: 4.68, isVideoPlaying: true,
    videoPlayBackRate: 1, syncMode: 'auto' as const,
    setMaxSec: vi.fn(), setCurrentTime: vi.fn(), setIsVideoPlaying: vi.fn(),
  };
  const clock = renderHook(() => usePackagePlaybackClock(params));
  const player = renderHook(({ target }) => {
    useMediaTimeSync(primary, true, target - offset, true, 1, 'video_0');
    useMediaTimeSync(secondary, true, target, true, 1, 'video_1');
  }, {
    initialProps: { target: 5.95 },
    wrapper: ({ children }) => (
      <RunningPackageTime.Provider value={clock.result.current.readRunningTime}>
        {children}
      </RunningPackageTime.Provider>
    ),
  });
  function tick(ms: number) {
    now.mockReturnValue(ms);
    act(() => frame(ms));
  }
  tick(20);
  return {primary, secondary, clock, player, tick, params, mediaAngles, syncData};
}

function runningPair() {
  const {primary, secondary, clock, player, tick, params, mediaAngles, syncData} = alignedPair();
  primary.video.currentTime = committed - offset;
  secondary.video.currentTime = before;
  tick(390);
  expect(params.setCurrentTime.mock.lastCall?.[0]).toBeCloseTo(committed - offset);
  return {
    primary, secondary, clock, player, tick,
    buffering: () => isPackageMediaBuffering(mediaAngles, syncData, committed - offset),
  };
}

it('closes a 307.633ms lag in one bounded seek and rejects only the settled hold', () => {
  const { player, clock, primary, secondary, tick, buffering } = runningPair();
  player.rerender({ target: committed });
  expect(primary.writes).toEqual([]);
  expect(secondary.writes).toHaveLength(1);
  const [target] = secondary.writes;
  expect(target - before).toBeLessThanOrEqual(0.30);
  expect(target - before).toBeGreaterThanOrEqual(0.149);
  expect(committed - target).toBeLessThan(0.015);
  expect(buffering()).toBe(false);
  tick(470); // Still seeking at 80ms: a real hold remains mandatory.
  expect(clock.result.current.holdPlayback).toBe(true);
  expect(clock.result.current.confirmPlaybackHold()).toBe(true);
  vi.mocked(performance.now).mockReturnValue(504);
  primary.video.currentTime = 5.159255;
  secondary.video.currentTime = 6.346246;
  secondary.state.seeking = false;
  act(() => { expect(clock.result.current.confirmPlaybackHold()).toBe(false); });
  expect(clock.result.current.holdPlayback).toBe(false);
  tick(700);
  player.rerender({ target: primary.video.currentTime + offset });
  expect(secondary.writes).toHaveLength(1);
  expect(primary.writes).toEqual([]);
});

it.each(['unbuffered', 'stale-primary', 'receding-primary', 'partial', 'large', 'explicit', 'rate'] as const)(
  'keeps the full correction and never skips a genuine hold for %s',
  reason => {
    const { player, clock, primary, secondary, buffering } = runningPair();
    if (reason === 'unbuffered') secondary.state.bufferedEnd = committed - 0.001;
    if (reason === 'stale-primary') primary.video.currentTime += 0.25;
    if (reason === 'receding-primary') primary.video.currentTime -= 0.02;
    if (reason === 'partial') secondary.current.seekable = () => ranges(12);
    if (reason === 'large') secondary.video.currentTime = 5.5;
    if (reason === 'rate') secondary.video.playbackRate = 1.5;
    if (reason === 'explicit') act(() => {
      window.dispatchEvent(new CustomEvent('video-seek-start', { detail: { time: committed - offset } }));
    });
    player.rerender({ target: committed });
    expect(secondary.writes).toEqual([committed]);
    expect(buffering()).toBe(true);
    expect(clock.result.current.confirmPlaybackHold()).toBe(true);
  },
);

// Recorded oversized corrections from two distinct macOS traces.
// These exercise the consequence, not the upstream cause of decoder lag.
it.each([
  [6.342654, 5.973194],
  [7.239249, 6.640717],
  [11.859944, 11.210399],
])('never disguises a large running correction at %s as a settled bounded step', (target, position) => {
  const { player, clock, primary, secondary, tick } = runningPair();
  primary.video.currentTime = target - offset;
  secondary.video.currentTime = position;
  tick(500);
  player.rerender({ target });
  expect(secondary.writes).toEqual([target]);
  expect(primary.writes).toEqual([]);
  tick(516);
  expect(clock.result.current.holdPlayback).toBe(true);
  expect(clock.result.current.confirmPlaybackHold()).toBe(true);
  secondary.state.seeking = false;
  tick(565);
  expect(clock.result.current.holdPlayback).toBe(false);
});

// Job 155905857518: advancing 775 ms and 613 ms from playing to the
// third timeupdate. Repeat that measured progression, not a preset seek.
// Coalescing commits and delaying an individual render are separate inputs.
it.each([
  ['equal clocks, coalesced', true, false, 0, 0],
  ['slower secondary, regular', false, true, 0, 162],
  ['slower secondary, delayed render', false, true, 100, 162],
  ['one delayed render before coalescing', false, false, 100, 162],
  ['slower secondary, coalesced', false, false, 0, 324],
] as const)('%s: distinguish missed observations from accumulated lag', (_, equal, regular, delay, expected) => {
  const {primary, secondary, clock, player, tick, params} = alignedPair();
  for (const [master,other] of [[240,179],[516,406],[775,613],[1015,792],[1291,1019],[1550,1226]]) {
    primary.video.currentTime = 4.7 + master / 1000;
    secondary.video.currentTime = 5.95 + (equal ? master : other) / 1000;
    tick(20 + master);
    const committedTime = params.setCurrentTime.mock.lastCall?.[0];
    expect(committedTime).toBeCloseTo(primary.video.currentTime, 5);
    if (!regular && master !== 1550 && !(delay && master === 775)) continue;
    const from = secondary.video.currentTime;
    player.rerender({target: committedTime + offset - delay / 1000});
    if (!secondary.writes.length) continue;
    expect(Math.round(1000 * (secondary.writes[0] - from))).toBe(expected);
    expect(secondary.writes[0]).toBeCloseTo(primary.video.currentTime + offset,5);
    tick(20 + master + 16);
    expect(clock.result.current.holdPlayback).toBe(expected > 300);
    if (expected > 300) expect(clock.result.current.confirmPlaybackHold()).toBe(true);
    break;
  }
  expect(secondary.writes).toHaveLength(expected ? 1 : 0);
  expect(primary.writes).toEqual([]);
});

it.each(['partial', 'unbuffered', 'oversized', 'primary-moved', 'slower-rate'] as const)(
  'does not add a stale-render seek for %s',
  block => {
    const { primary, secondary, player, tick } = alignedPair();
    primary.video.currentTime += block === 'oversized' ? 0.6 : 0.4;
    secondary.video.currentTime += 0.2;
    tick(420);
    if (block === 'partial') secondary.current.seekable = () => ranges(12);
    if (block === 'unbuffered') secondary.state.bufferedEnd = 6.35;
    if (block === 'primary-moved') primary.video.currentTime += 0.05;
    if (block === 'slower-rate') secondary.video.playbackRate = 0.5;
    player.rerender({target: 6.25});
    expect(secondary.writes).toEqual([]);
    expect(primary.writes).toEqual([]);
  },
);
