// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { catchUpAfterLocalSeek, clearLocalDriftSeek, isRecentLocalDriftSeek, noteLocalDriftSeek } from './localDriftSeek';

afterEach(() => vi.restoreAllMocks());

function correction() {
  const video = document.createElement('video');
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
  const state = { frames: 113, dropped: 0, time: 6.22, seeking: false, ready: 4, end: 32 };
  const source = 'file:///synthetic-secondary.mp4';
  Object.defineProperties(video, {
    currentSrc: { value: source },
    currentTime: { get: () => state.time },
    paused: { value: false },
    readyState: { get: () => state.ready },
    seeking: { get: () => state.seeking },
    buffered: { value: { length: 1, start: () => 0, end: () => state.end } },
    getVideoPlaybackQuality: { value: () => ({
      totalVideoFrames: state.frames, droppedVideoFrames: state.dropped,
    }) },
  });
  noteLocalDriftSeek(video, 6.38);
  state.time = 6.38;
  state.seeking = true;
  state.ready = 1;
  const recent = (ms: number): boolean => {
    clock.mockReturnValue(ms);
    return isRecentLocalDriftSeek(video, source, 6.38 + ms / 1000);
  };
  return { video, state, recent };
}

it('keeps a marked, buffered seek running while reference frames advance, then holds on a stall', () => {
  const { state, recent } = correction();
  expect(recent(2)).toBe(true);
  state.frames = 178;
  expect(recent(107)).toBe(true);
  state.frames = 179;
  expect(recent(108)).toBe(true);
  expect(recent(188)).toBe(false);
  state.frames++;
  expect(recent(189)).toBe(false);
});

it('ignores the seek jump, dropped-only frames and waiting without decoder progress', () => {
  const { state, recent } = correction();
  state.frames += 65;
  state.dropped += 65;
  expect(recent(80)).toBe(false);
});

it('limits every correction even when frames keep advancing', () => {
  const { state, recent } = correction();
  for (const elapsed of [60, 110, 180, 240]) {
    state.frames++;
    expect(recent(elapsed)).toBe(true);
  }
  state.frames++;
  expect(recent(250)).toBe(false);
});

it('recognizes normal playback after landing and immediately honors missing media or an explicit seek', () => {
  const { video, state, recent } = correction();
  state.seeking = false;
  state.time += 0.025;
  expect(recent(106)).toBe(true);
  state.end = 6.4;
  expect(recent(107)).toBe(false);
  state.end = 32;
  clearLocalDriftSeek(video);
  expect(recent(108)).toBe(false);
});

it('bounds one- and two-step recovery and keeps large or unbuffered seeks exact', () => {
  const { video, state } = correction();
  state.seeking = false;
  state.ready = 4;
  state.time = 5.897804;
  const target = 6.255737;
  const step = noteLocalDriftSeek(video, target, true);
  expect(step - state.time).toBeLessThanOrEqual(0.3);
  expect(target - step).toBeLessThan(0.15);
  expect(isRecentLocalDriftSeek(video, video.currentSrc, target)).toBe(true);
  expect(noteLocalDriftSeek(video, target)).toBe(target);
  expect(isRecentLocalDriftSeek(video, video.currentSrc, target)).toBe(false);
  const macTarget = state.time + 0.465237;
  const first = noteLocalDriftSeek(video, macTarget, true);
  expect(first - state.time).toBeGreaterThan(0.29);
  expect(first - state.time).toBeLessThanOrEqual(0.3);
  expect(isRecentLocalDriftSeek(video, video.currentSrc, macTarget)).toBe(true);
  expect(isRecentLocalDriftSeek(video, video.currentSrc, macTarget + 0.08)).toBe(true);
  expect(isRecentLocalDriftSeek(video, video.currentSrc, macTarget + 0.31)).toBe(false);
  state.time = first;
  expect(noteLocalDriftSeek(video, macTarget, true)).toBe(macTarget);
  const large = state.time + 0.7;
  expect(noteLocalDriftSeek(video, large, true)).toBe(large);
  expect(isRecentLocalDriftSeek(video, video.currentSrc, large)).toBe(false);
  state.end = target - 0.01;
  expect(noteLocalDriftSeek(video, target, true)).toBe(target);
  expect(isRecentLocalDriftSeek(video, video.currentSrc, target)).toBe(false);
});


it('recovers a landed muted seek from decoded media time, then restores normal speed', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const { video, state } = correction();
    const target = 6.8;
    state.seeking = false;
    state.ready = 4;
    state.time = 6.36;
    video.muted = true;
    const land = () => {
      state.time = 6.36;
      noteLocalDriftSeek(video, target, true);
      state.time = target - 0.18;
    };
    land();
    expect(catchUpAfterLocalSeek(video, target)).toBe(true);
    expect(video.playbackRate).toBe(1.5);
    state.time = target - 0.06;
    expect(catchUpAfterLocalSeek(video, target)).toBe(false);
    expect(video.playbackRate).toBe(1);
    land();
    expect(catchUpAfterLocalSeek(video, target)).toBe(true);
    vi.advanceTimersByTime(500);
    expect(video.playbackRate).toBe(1);
    land();
    expect(catchUpAfterLocalSeek(video, target)).toBe(true);
    video.playbackRate = 1.75;
    video.dispatchEvent(new Event('pause'));
    expect(video.playbackRate).toBe(1.75);
    video.playbackRate = 1;
    land();
    video.muted = false;
    expect(catchUpAfterLocalSeek(video, target)).toBe(false);
    video.muted = true;
    state.end = target - 0.05;
    expect(catchUpAfterLocalSeek(video, target)).toBe(false);
    state.end = 32;
    noteLocalDriftSeek(video, target);
    expect(catchUpAfterLocalSeek(video, target)).toBe(false);
    clearLocalDriftSeek(video);
  } finally {
    vi.useRealTimers();
  }
});
