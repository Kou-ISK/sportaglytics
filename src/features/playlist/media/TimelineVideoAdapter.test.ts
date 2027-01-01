// @vitest-environment jsdom
import { parallelClock } from './parallelClock';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TimelineVideoAdapter } from './TimelineVideoAdapter';
import type { MediaTimeline } from '../../../shared/media/mediaTimeline';
const timeline: MediaTimeline = {
  offsetSeconds: 2,
  clips: [
    {
      id: 'C',
      source: '/media/C.mp4',
      timelineStartSeconds: 1,
      durationSeconds: 6,
    },
    {
      id: 'D',
      source: '/media/D.mp4',
      timelineStartSeconds: 8,
      durationSeconds: 6,
    },
  ],
};
beforeEach(() => vi.restoreAllMocks());
const createVideo = () => {
  const video = document.createElement('video');
  Object.defineProperty(video, 'readyState', { configurable: true, value: 4 });
  vi.spyOn(video, 'load').mockImplementation(() => undefined);
  vi.spyOn(video, 'pause').mockImplementation(() => undefined);
  vi.spyOn(video, 'play').mockResolvedValue(undefined);
  return video;
};
describe('Playlist package video adapter', () => {
  it('keeps the last angle frame mounted at the exact endpoint, preserving internal gaps', () => {
    const video = createVideo();
    const player = new TimelineVideoAdapter(video, timeline);
    expect(player.sync(12, false, true)).toBe(true);
    expect(video.currentTime).toBe(6);
    expect(video.style.visibility).not.toBe('hidden');
    player.sync(5.5, false, true);
    expect(video.style.visibility).toBe('hidden');
  });
  it('pauses a running clock before assigning a precise stopped position', () => {
    const video = createVideo();
    const log: string[] = [];
    Object.defineProperty(video, 'paused', { get: () => !running });
    let running = true,
      clock = 0;
    vi.mocked(video.pause).mockImplementation(() => {
      running = false;
      log.push('pause');
    });
    Object.defineProperty(video, 'currentTime', {
      get: () => clock,
      set: (v: number) => {
        clock = v;
        log.push('seek');
      },
    });
    new TimelineVideoAdapter(video, timeline).sync(3, false, true);
    expect(log.indexOf('pause')).toBeLessThan(log.indexOf('seek'));
    expect(clock).toBe(4);
  });
  it('does not suppress the small first step of a 0.5x held reverse seek', () => {
    const video = createVideo();
    const player = new TimelineVideoAdapter(video, timeline);
    player.sync(2, false, true);
    player.sync(2 - 0.5 / 60, false, true);
    expect(video.currentTime).toBeCloseTo(3 - 0.5 / 60, 6);
  });
  it('observes the real package time with its bound offset and rejects old placements', () => {
    const video = createVideo();
    const player = new TimelineVideoAdapter(video, timeline);
    player.sync(2, true);
    video.currentTime = 3.3;
    expect(player.observedTime(2)).toBeCloseTo(2.3);
    expect(player.observedTime(9)).toBeNull();
    player.invalidatePosition();
    expect(player.observedTime(2)).toBeNull();
    player.sync(3, false, true);
    expect(player.observedTime(3)).toBe(3);
  });

  it('distinguishes true gaps from a decoder waiting for the current source', () => {
    const video = createVideo();
    const player = new TimelineVideoAdapter(video, timeline);
    expect(player.hasMediaAt(2)).toBe(true);
    expect(player.observedTime(2)).toBeNull();
    expect(player.hasMediaAt(5.5)).toBe(false);
    player.sync(2, true);
    Object.defineProperty(video, 'readyState', {
      configurable: true,
      value: 1,
    });
    expect(player.hasMediaAt(2)).toBe(true);
    expect(player.observedTime(2)).toBe(2);
    expect(player.sync(2, true)).toBe(false);
  });

  it('does not reuse an identical source URL at a different timeline placement', () => {
    const video = createVideo();
    const repeated: MediaTimeline = {
      offsetSeconds: 0,
      clips: [
        {
          id: 'first',
          source: '/media/C.mp4',
          timelineStartSeconds: 0,
          durationSeconds: 6,
        },
        {
          id: 'second',
          source: '/media/C.mp4',
          timelineStartSeconds: 6,
          durationSeconds: 6,
        },
      ],
    };
    const player = new TimelineVideoAdapter(video, repeated);
    player.sync(5, true);
    expect(player.observedTime(6)).toBeNull();
    player.sync(6, true);
    expect(video.currentTime).toBe(0);
    expect(player.observedTime(6)).toBe(6);
    expect(video.load).toHaveBeenCalledOnce();
  });
  it('seeks a later clip in local seconds and hides the actual gap', () => {
    const video = createVideo();
    const player = new TimelineVideoAdapter(video, timeline);
    player.sync(2, false, true);
    expect(video.src).toBe('file:///media/C.mp4');
    expect(video.currentTime).toBe(3);
    player.sync(5.5, false);
    expect(video.hasAttribute('src')).toBe(false);
    expect(video.style.visibility).toBe('hidden');
    player.sync(9, false, true);
    expect(video.src).toBe('file:///media/D.mp4');
    expect(video.currentTime).toBe(3);
    expect(video.style.visibility).toBe('');
  });
  it('waits for metadata after a source switch and does not reload on pause/resume', () => {
    const video = createVideo();
    Object.defineProperty(video, 'readyState', {
      configurable: true,
      value: 0,
    });
    const player = new TimelineVideoAdapter(video, timeline);
    expect(player.sync(9, true)).toBe(false);
    expect(video.play).not.toHaveBeenCalled();
    Object.defineProperty(video, 'readyState', {
      configurable: true,
      value: 4,
    });
    expect(player.sync(9, true)).toBe(true);
    expect(video.currentTime).toBe(3);
    player.sync(9, false);
    player.sync(9, true);
    expect(video.load).toHaveBeenCalledOnce();
  });
});

it('keeps the leader time when the third camera ends on the previous resource', () => {
  const videos = [createVideo(), createVideo(), createVideo()];
  const clip = (id: string, start: number, duration: number) => ({
    id,
    source: '/media/' + id + '.mp4',
    timelineStartSeconds: start,
    durationSeconds: duration,
  });
  const cameras = [
    { offsetSeconds: 0, clips: [clip('leader', 0, 5)] },
    { offsetSeconds: 0, clips: [clip('other', 0, 5)] },
    {
      offsetSeconds: 0.25,
      clips: [clip('left', 0, 2.25), clip('right', 2.25, 3)],
    },
  ];
  let frame: FrameRequestCallback;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((fn) => {
    frame = fn;
    return 1;
  });
  const update = vi.fn(),
    error = vi.fn();
  const clock = parallelClock(videos, cameras, 1.9, 4, update, error);
  try {
    clock.toggle();
    frame!(0);
    const follower = videos[2];
    expect(follower.src).toContain('left.mp4');
    Object.defineProperty(follower, 'ended', {
      get: () => follower.src.endsWith('left.mp4'),
    });
    videos[0].currentTime = 2.01;
    frame!(110);
    expect(error).not.toHaveBeenCalled();
    expect(update).toHaveBeenLastCalledWith(2.01, true, true);
    expect(follower.src).toContain('right.mp4');
    expect(follower.currentTime).toBeCloseTo(0.01);
    clock.seek(2.5);
    frame!(125);
    expect(follower.currentTime).toBeCloseTo(0.5);
    Object.defineProperty(videos[1], 'ended', { value: true });
    frame!(140);
    expect(error).toHaveBeenCalledOnce();
    expect(videos.every((v) => vi.mocked(v.pause).mock.calls.length)).toBe(
      true,
    );
  } finally {
    clock.dispose();
  }
});
