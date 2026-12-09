// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { PackageMediaAngle } from '../../../../types/package/media';
import { getVideoJsPlayer } from '../../shared/videojs/videoJsAdapter';
import { prepareLocalAngleStart } from './prepareLocalAngleStart';

vi.mock('../../shared/videojs/videoJsAdapter', () => ({
  getVideoJsPlayer: vi.fn(),
}));
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

function fixture() {
  vi.useFakeTimers();
  const angles: PackageMediaAngle[] = ['a', 'b'].map((name) => ({
    id: name,
    name,
    sourceKind: 'local',
    clips: [
      {
        id: name,
        source: 'file:///' + name,
        sourceKind: 'local',
        durationSeconds: 32,
        timelineStartSeconds: 0,
        gapBeforeSeconds: 0,
      },
    ],
  }));
  const videos = angles.map((angle, index) => {
    const video = document.createElement('video');
    document.createElement('div').append(video);
    Object.defineProperties(video, {
      currentSrc: { value: angle.clips[0].source, configurable: true },
      readyState: { value: 4, configurable: true },
      paused: { value: !!index, configurable: true },
      buffered: {
        value: { length: 1, start: () => 0, end: () => 32 },
        configurable: true,
      },
    });
    video.currentTime = index ? 5.25 : 4;
    return video;
  });
  vi.mocked(getVideoJsPlayer).mockImplementation((id) => ({
    el: () => videos[Number(id.slice(-1))].parentElement!,
  }));
  return {
    angles,
    videos,
    start: (valid = () => true) =>
      prepareLocalAngleStart(
        angles,
        { isAnalyzed: true, syncOffset: 1.25 },
        4,
        valid,
      ),
  };
}

it('prepares the delayed angle at the decoded primary position and stops at its first play', () => {
  const {
    videos: [primary, secondary],
    start,
  } = fixture();
  start();
  primary.currentTime = 4.386;
  vi.advanceTimersByTime(40);
  expect(secondary.currentTime).toBeCloseTo(5.636);
  Object.defineProperty(secondary, 'paused', { value: false });
  primary.currentTime = 4.9;
  vi.advanceTimersByTime(90);
  expect(secondary.currentTime).toBeCloseTo(5.636);
  expect(primary.currentTime).toBe(4.9);
  expect(primary.playbackRate).toBe(1);
  expect(secondary.playbackRate).toBe(1);
  expect(vi.getTimerCount()).toBe(0);
});

it.each([
  'explicit seek',
  'source changed',
  'unbuffered',
  'running',
  'fragmented',
  'disposed',
])('preserves normal placement on %s', (reason) => {
  const {
    angles,
    videos: [primary, secondary],
    start,
  } = fixture();
  if (reason === 'fragmented') angles[1].playbackFormat = 'fragmented-mp4';
  if (reason === 'running')
    Object.defineProperty(secondary, 'paused', { value: false });
  const stop = start(() => reason !== 'explicit seek');
  if (reason === 'source changed')
    Object.defineProperty(secondary, 'currentSrc', { value: 'file:///other' });
  if (reason === 'unbuffered')
    Object.defineProperty(secondary, 'buffered', { value: { length: 0 } });
  if (reason === 'disposed') stop();
  primary.currentTime = 4.42;
  vi.advanceTimersByTime(100);
  expect(secondary.currentTime).toBe(5.25);
  stop();
});
