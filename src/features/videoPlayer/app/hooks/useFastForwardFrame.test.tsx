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
    paused: { value: false },
  });
  video.playbackRate = 6;
  let id = 0;
  let show: ((now: number, frame: { mediaTime: number }) => void) | undefined;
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
  const draw = (pts: number) => show?.(performance.now(), { mediaTime: pts });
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
