// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { followDecodedPrimary, restoreLocalAngleRate } from './localAngleRate';

function pair() {
  const video = document.createElement('video');
  const buffered = { length: 1, start: () => 0, end: () => 32 };
  Object.defineProperties(video, {
    paused: { value: false, configurable: true },
    readyState: { value: 4, configurable: true },
    buffered: { value: buffered, configurable: true },
  });
  video.muted = true;
  video.currentTime = 5.588099;
  return video;
}

describe('running muted local secondary', () => {
  it('converges from the measured late start without seeking, pausing or changing the master', () => {
    const video = pair();
    let primaryTarget = 5.974422;
    for (let frame = 0; frame < 240; frame++) {
      const before = video.currentTime;
      expect(followDecodedPrimary(video, primaryTarget, 1)).toBe(true);
      expect(video.currentTime).toBe(before);
      expect(video.playbackRate).toBeGreaterThanOrEqual(1);
      expect(video.playbackRate).toBeLessThanOrEqual(1.25);
      video.currentTime += video.playbackRate / 60;
      primaryTarget += 1 / 60;
    }
    expect(Math.abs(video.currentTime - primaryTarget)).toBeLessThan(0.035);
    expect(video.playbackRate).toBe(1);
  });

  it('restores the selected rate on a discontinuity, pause, missing buffered range or audible track', () => {
    const video = pair();
    for (const stop of ['jump', 'pause', 'missing', 'audible']) {
      video.muted = true;
      Object.defineProperty(video, 'paused', {
        value: false,
        configurable: true,
      });
      Object.defineProperty(video, 'buffered', {
        value: { length: 1, start: () => 0, end: () => 32 },
        configurable: true,
      });
      expect(followDecodedPrimary(video, 5.9, 1.5)).toBe(true);
      if (stop === 'pause')
        Object.defineProperty(video, 'paused', { value: true });
      if (stop === 'missing')
        Object.defineProperty(video, 'buffered', { value: { length: 0 } });
      if (stop === 'audible') video.muted = false;
      expect(followDecodedPrimary(video, stop === 'jump' ? 10 : 5.9, 1.5)).toBe(
        false,
      );
      expect(video.playbackRate).toBe(1.5);
    }
    video.muted = true;
    followDecodedPrimary(video, 5.9, 1);
    restoreLocalAngleRate(video, 2);
    expect(video.playbackRate).toBe(2);
  });
});
