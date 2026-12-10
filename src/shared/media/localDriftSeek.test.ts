// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { clearLocalDriftSeek, isRecentLocalDriftSeek, noteLocalDriftSeek } from './localDriftSeek';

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

it('uses one buffered step only when it can reach the permitted running lag', () => {
  const { video, state } = correction();
  state.seeking = false;
  state.ready = 4;
  state.time = 5.897804;
  const target = 6.255737;
  const step = noteLocalDriftSeek(video, target, 0.15);
  expect(step - state.time).toBeLessThanOrEqual(0.3);
  expect(target - step).toBeLessThan(0.15);
  expect(isRecentLocalDriftSeek(video, video.currentSrc, target)).toBe(true);
  expect(noteLocalDriftSeek(video, target)).toBe(target);
  expect(isRecentLocalDriftSeek(video, video.currentSrc, target)).toBe(false);
  const large = state.time + 0.7;
  expect(noteLocalDriftSeek(video, large, 0.15)).toBe(large);
  expect(isRecentLocalDriftSeek(video, video.currentSrc, large)).toBe(false);
  state.end = target - 0.01;
  expect(noteLocalDriftSeek(video, target, 0.15)).toBe(target);
  expect(isRecentLocalDriftSeek(video, video.currentSrc, target)).toBe(false);
});
