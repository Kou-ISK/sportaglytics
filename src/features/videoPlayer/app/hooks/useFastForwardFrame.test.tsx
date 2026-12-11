// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { getVideoJsPlayer } from '../../shared/videojs/videoJsAdapter';
import { useFastForwardFrame } from './useFastForwardFrame';

vi.mock('../../shared/videojs/videoJsAdapter', () => ({
  getVideoJsPlayer: vi.fn(),
}));
afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function fixture() {
  const source = 'file:///motion.mp4';
  const root = document.createElement('div');
  const video = root.appendChild(document.createElement('video'));
  document.body.appendChild(root);
  Object.defineProperties(video, {
    currentSrc: { configurable: true, value: source },
    paused: { configurable: true, value: false },
  });
  video.playbackRate = 6;
  let id = 0;
  let show:
    | ((
        now: number,
        frame: { mediaTime: number; presentedFrames?: number },
      ) => void)
    | undefined;
  Object.defineProperties(video, {
    requestVideoFrameCallback: {
      value: (next: typeof show) => {
        show = next;
        return ++id;
      },
    },
    cancelVideoFrameCallback: {
      value: () => {
        show = undefined;
      },
    },
  });
  vi.mocked(getVideoJsPlayer).mockReturnValue({ el: () => root });
  const hook = renderHook(() => useFastForwardFrame(source));
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
  const draw = (pts: number, presentedFrames?: number) =>
    show?.(performance.now(), { mediaTime: pts, presentedFrames });
  return { video, hook, clock, draw, queued: () => show };
}

it('takes the last presented PTS through a brief 6x to 1x direction switch', () => {
  const { video, hook, clock, draw } = fixture();
  video.currentTime = 21;
  expect(hook.result.current()).toBeUndefined();
  draw(20.6);
  video.playbackRate = 1;
  video.dispatchEvent(new Event('ratechange'));
  expect(hook.result.current()).toBe(20.6);
  clock.mockReturnValue(1101);
  expect(hook.result.current()).toBeUndefined();
});

it.each(['seeking', 'emptied', 'loadstart', 'pause', 'video-seek-start'])(
  'drops the previous forward frame on %s',
  (event) => {
    const { video, hook, draw } = fixture();
    draw(20.6);
    (event === 'video-seek-start' ? window : video).dispatchEvent(
      new Event(event),
    );
    expect(hook.result.current()).toBeUndefined();
  },
);

it('rejects a different source or detached element even before the next event', () => {
  const { video, hook, draw } = fixture();
  draw(20);
  Object.defineProperty(video, 'currentSrc', { value: 'file:///another.mp4' });
  expect(hook.result.current()).toBeUndefined();
  video.remove();
  expect(hook.result.current()).toBeUndefined();
});

it('ignores a callback queued before an explicit seek to the same file', () => {
  const { video, hook, queued, draw } = fixture();
  const stale = queued();
  video.dispatchEvent(new Event('seeking'));
  video.dispatchEvent(new Event('seeked'));
  stale?.(performance.now(), { mediaTime: 40 });
  expect(hook.result.current()).toBeUndefined();
  draw(11);
  expect(hook.result.current()).toBe(11);
});

it('uses freshly presented normal-speed images after releasing fast-forward', () => {
  const { video, hook, draw, clock } = fixture();
  draw(20.6);
  video.playbackRate = 1;
  video.dispatchEvent(new Event('ratechange'));
  clock.mockReturnValue(1050);
  draw(20.67);
  clock.mockReturnValue(1120);
  draw(20.73);
  expect(hook.result.current()).toBe(20.73);

  // The playback-rate transition may also pause and resume the HTML player.
  video.dispatchEvent(new Event('pause'));
  expect(hook.result.current()).toBeUndefined();
  video.dispatchEvent(new Event('playing'));
  clock.mockReturnValue(1165);
  draw(20.76);
  expect(hook.result.current()).toBe(20.76);
  clock.mockReturnValue(1266);
  expect(hook.result.current()).toBeUndefined();
});

it('retains a visible low-rate image across a long tick only with an unchanged frame count', () => {
  const { video, hook, clock, draw } = fixture();
  const quality = { totalVideoFrames: 42, droppedVideoFrames: 2 };
  Object.defineProperty(video, 'getVideoPlaybackQuality', {
    value: () => quality,
  });
  draw(14.833333);
  video.playbackRate = 1;
  clock.mockReturnValue(1130);
  video.currentTime = 14.95;
  expect(hook.result.current()).toBe(14.833333);
  quality.totalVideoFrames++;
  quality.droppedVideoFrames++;
  expect(hook.result.current()).toBe(14.833333);
  quality.totalVideoFrames++;
  expect(hook.result.current()).toBeUndefined();
  draw(15);
  expect(hook.result.current()).toBe(15);
  video.dispatchEvent(new Event('seeking'));
  expect(hook.result.current()).toBeUndefined();
});

it('uses the last 1x image within one observed frame when the counter leads the callback', () => {
  const { video, hook, clock, draw } = fixture();
  video.playbackRate = 1;
  const quality = { totalVideoFrames: 366, droppedVideoFrames: 0 };
  Object.defineProperty(video, 'getVideoPlaybackQuality', {
    value: () => quality,
  });
  draw(27.5, 42);
  clock.mockReturnValue(1250);
  quality.totalVideoFrames++;
  draw(27.75, 43);
  clock.mockReturnValue(1441);
  video.currentTime = 27.92112;
  quality.totalVideoFrames++;
  expect(hook.result.current()).toBe(27.75);
  quality.totalVideoFrames++;
  expect(hook.result.current()).toBeUndefined();
  quality.totalVideoFrames--;
  video.currentTime = 28;
  expect(hook.result.current()).toBeUndefined();
  video.currentTime = 27.99;
  clock.mockReturnValue(1501);
  expect(hook.result.current()).toBeUndefined();
  draw(28.25, 45);
  quality.totalVideoFrames++;
  clock.mockReturnValue(1650);
  video.currentTime = 28.4;
  expect(hook.result.current()).toBeUndefined();
});

it.each([true, false])(
  'anchors at the settled local seek while awaiting a frame (paused %s)',
  (paused) => {
    const { video, hook, draw } = fixture();
    Object.defineProperties(video, {
      paused: { configurable: true, value: paused },
      readyState: { value: HTMLMediaElement.HAVE_CURRENT_DATA },
    });
    video.playbackRate = 1;
    video.currentTime = 25.749392;
    video.dispatchEvent(new Event('seeking'));
    expect(hook.result.current()).toBeUndefined();
    video.dispatchEvent(new Event('seeked'));
    expect(hook.result.current()).toBe(25.749392);
    window.dispatchEvent(new Event('video-seek-start'));
    expect(hook.result.current()).toBeUndefined();
    Object.defineProperty(video, 'paused', { value: false });
    video.dispatchEvent(new Event('playing'));
    draw(25.733333);
    expect(hook.result.current()).toBe(25.733333);
  },
);

it('keeps the first normal-speed image after 6x when the next image has only been counted', () => {
  const { video, hook, clock, draw } = fixture();
  const quality = { totalVideoFrames: 21190, droppedVideoFrames: 0 };
  Object.defineProperty(video, 'getVideoPlaybackQuality', {
    value: () => quality,
  });
  draw(14.666667, 204);
  video.playbackRate = 1;
  video.dispatchEvent(new Event('ratechange'));
  quality.totalVideoFrames++;
  clock.mockReturnValue(1102);
  draw(14.833333, 205);
  quality.totalVideoFrames++;
  clock.mockReturnValue(1256);
  video.currentTime = 14.980352;
  expect(hook.result.current()).toBe(14.833333);
});

it('starts behind the last 6x image if 1x has not yet presented a frame', () => {
  const { video, hook, clock, draw } = fixture();
  const quality = { totalVideoFrames: 12558, droppedVideoFrames: 0 };
  Object.defineProperty(video, 'getVideoPlaybackQuality', {
    value: () => quality,
  });
  draw(28.333333, 91);
  clock.mockReturnValue(1020.6);
  quality.totalVideoFrames++;
  draw(28.5, 92);
  video.playbackRate = 1;
  video.dispatchEvent(new Event('ratechange'));
  quality.totalVideoFrames++;
  clock.mockReturnValue(1130.1);
  video.currentTime = 28.621312;
  expect(hook.result.current()).toBe(28.5);
  quality.totalVideoFrames++;
  expect(hook.result.current()).toBeUndefined();
});

it('observes the settled seek image presented between seeked and playing', () => {
  const { video, hook, draw } = fixture();
  Object.defineProperty(video, 'readyState', {
    value: HTMLMediaElement.HAVE_CURRENT_DATA,
  });
  video.playbackRate = 1;
  video.dispatchEvent(new Event('seeking'));
  Object.defineProperty(video, 'paused', { value: true });
  video.dispatchEvent(new Event('pause'));
  video.currentTime = 14.279508;
  video.dispatchEvent(new Event('seeked'));
  draw(14.166667, 118);
  Object.defineProperty(video, 'paused', { value: false });
  video.dispatchEvent(new Event('playing'));
  expect(hook.result.current()).toBe(14.166667);
  video.dispatchEvent(new Event('seeking'));
  expect(hook.result.current()).toBeUndefined();
});

it('uses the only observed 6x image across key release until a second image is counted', () => {
  const { video, hook, draw, clock } = fixture();
  const quality = { totalVideoFrames: 13909, droppedVideoFrames: 0 };
  Object.defineProperty(video, 'getVideoPlaybackQuality', {
    value: () => quality,
  });
  draw(14.833333, 334);
  video.playbackRate = 1;
  video.dispatchEvent(new Event('ratechange'));
  quality.totalVideoFrames++;
  clock.mockReturnValue(1164);
  video.currentTime = 14.932371;
  expect(hook.result.current()).toBe(14.833333);
  quality.totalVideoFrames++;
  expect(hook.result.current()).toBeUndefined();
});

it('uses the presented normal-speed image after the handoff skipped a callback', () => {
  const { video, hook, draw, clock } = fixture();
  const quality = { totalVideoFrames: 13909, droppedVideoFrames: 0 };
  Object.defineProperty(video, 'getVideoPlaybackQuality', {
    value: () => quality,
  });
  draw(14.666667, 1685);
  video.playbackRate = 1;
  video.dispatchEvent(new Event('ratechange'));
  quality.totalVideoFrames += 2;
  clock.mockReturnValue(1169);
  draw(15, 1687);
  quality.totalVideoFrames++;
  clock.mockReturnValue(1305);
  video.currentTime = 15.14733;
  expect(hook.result.current()).toBe(15);
  video.dispatchEvent(new Event('seeking'));
  expect(hook.result.current()).toBeUndefined();
});

it('uses the decoded PTS when a seek image is drawn before seeked and the clock advances', () => {
  const { video, hook } = fixture();
  let closed = 0;
  vi.stubGlobal(
    'VideoFrame',
    class {
      timestamp = 15_500_000;
      close() {
        closed++;
      }
    },
  );
  try {
    Object.defineProperty(video, 'readyState', {
      value: HTMLMediaElement.HAVE_CURRENT_DATA,
    });
    video.playbackRate = 1;
    video.currentTime = 15.508651;
    video.dispatchEvent(new Event('seeking'));
    video.dispatchEvent(new Event('pause'));
    expect(hook.result.current()).toBeUndefined();
    video.dispatchEvent(new Event('seeked'));
    video.dispatchEvent(new Event('playing'));
    video.currentTime = 15.643024;
    expect(hook.result.current()).toBe(15.5);
    expect(closed).toBe(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
