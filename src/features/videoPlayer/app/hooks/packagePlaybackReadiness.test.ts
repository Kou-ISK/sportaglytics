// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import {
  clearLocalDriftSeek,
  noteLocalDriftSeek,
} from '../../../../shared/media/localDriftSeek';
import { formatSource } from '../../../../shared/media/videoSource';
import type { PackageMediaAngle } from '../../../../types/package/media';
import { getVideoJsPlayer } from '../../shared/videojs/videoJsAdapter';
import {
  runningLocalPrimaryTime,
  localAnglesReadyAtHold,
  commonProgressBeforeHold,
  measureDecodedProgress,
  isPackageMediaBuffering,
} from './packagePlaybackReadiness';

vi.mock('../../shared/videojs/videoJsAdapter', () => ({
  getVideoJsPlayer: vi.fn(),
}));
afterEach(() => vi.resetAllMocks());
const angles: PackageMediaAngle[] = [
  {
    id: 'one',
    name: 'One',
    sourceKind: 'local',
    clips: [
      {
        id: 'clip',
        sourceKind: 'local',
        source: 'media/clip.mp4',
        timelineStartSeconds: 10,
        durationSeconds: 20,
        gapBeforeSeconds: 10,
      },
    ],
  },
];
const fixture = () => {
  const root = document.createElement('div');
  const video = document.createElement('video');
  root.append(video);
  vi.mocked(getVideoJsPlayer).mockReturnValue({ el: () => root });
  return (
    readyState: number,
    seeking = false,
    ended = false,
    failed = false,
  ): void => {
    Object.defineProperties(video, {
      readyState: { configurable: true, value: readyState },
      seeking: { configurable: true, value: seeking },
      ended: { configurable: true, value: ended },
      error: { configurable: true, value: failed ? { code: 3 } : null },
    });
  };
};
it('waits for active native media with no future data or an unfinished seek', () => {
  const update = fixture();
  for (const ready of [0, 1, 2]) {
    update(ready);
    expect(isPackageMediaBuffering(angles, undefined, 15)).toBe(true);
  }
  update(4, true);
  expect(isPackageMediaBuffering(angles, undefined, 15)).toBe(true);
  update(3);
  expect(isPackageMediaBuffering(angles, undefined, 15)).toBe(false);
});
it('does not turn a terminal media error into an endless buffering hold', () => {
  fixture()(0, false, false, true);
  expect(isPackageMediaBuffering(angles, undefined, 15)).toBe(false);
});
it('keeps gaps and ended frames advancing so clip boundaries remain reachable', () => {
  const update = fixture();
  update(0);
  for (const time of [0, 9.9, 30, 40]) {
    expect(isPackageMediaBuffering(angles, undefined, time)).toBe(false);
  }
  update(2, false, true);
  expect(isPackageMediaBuffering(angles, undefined, 29.99)).toBe(false);
});
it('respects secondary angle placement and sync offsets', () => {
  fixture()(1);
  const sync = { isAnalyzed: true, syncOffset: 5 };
  const pair = [{ ...angles[0], clips: [] }, angles[0]];
  expect(isPackageMediaBuffering(pair, sync, 6)).toBe(true);
  expect(isPackageMediaBuffering(pair, sync, 26)).toBe(false);
});
it('leaves non-native players on their existing clock path', () => {
  expect(isPackageMediaBuffering(angles, undefined, 15)).toBe(false);
  vi.mocked(getVideoJsPlayer).mockReturnValue({
    el: () => document.createElement('div'),
  });
  expect(isPackageMediaBuffering(angles, undefined, 15)).toBe(false);
});

it('keeps the MSE append clock advancing through gaps but still waits for file fallbacks', () => {
  const root = document.createElement('div');
  const video = document.createElement('video');
  root.append(video);
  vi.mocked(getVideoJsPlayer).mockReturnValue({ el: () => root });
  const capture: PackageMediaAngle = {
    ...angles[0],
    playbackFormat: 'fragmented-mp4',
  };
  Object.defineProperties(video, {
    currentSrc: { configurable: true, value: 'blob:recording' },
    readyState: { configurable: true, value: 1 },
    seeking: { configurable: true, value: true },
  });
  expect(isPackageMediaBuffering([capture], undefined, 15)).toBe(false);
  // currentSrc is empty until the just-assigned MSE source is selected.
  video.src = 'blob:recording';
  Object.defineProperty(video, 'currentSrc', {
    configurable: true,
    value: '',
  });
  expect(isPackageMediaBuffering([capture], undefined, 15)).toBe(false);
  Object.defineProperties(video, {
    readyState: { configurable: true, value: 2 },
    seeking: { configurable: true, value: false },
  });
  expect(isPackageMediaBuffering([capture], undefined, 15)).toBe(false);
  Object.defineProperty(video, 'currentSrc', {
    configurable: true,
    value: 'file:///recording.mp4',
  });
  expect(isPackageMediaBuffering([capture], undefined, 15)).toBe(true);
});

it('still holds every peer when a regular file buffers beside MSE', () => {
  const roots = [document.createElement('div'), document.createElement('div')];
  for (const [index, root] of roots.entries()) {
    const video = document.createElement('video');
    root.append(video);
    Object.defineProperties(video, {
      currentSrc: { value: index ? 'file:///video.mp4' : 'blob:recording' },
      readyState: { value: 1 },
    });
  }
  vi.mocked(getVideoJsPlayer).mockImplementation((id) => ({
    el: () => roots[id === 'video_0' ? 0 : 1],
  }));
  expect(
    isPackageMediaBuffering(
      [{ ...angles[0], playbackFormat: 'fragmented-mp4' }, angles[0]],
      undefined,
      15,
    ),
  ).toBe(true);
});

it('range transport uses requested original time even on capture-marked angles and paused seeks', async () => {
  const { bindRangePlaybackClock } =
    await import('../../shared/playbackRanges/rangePlaybackRegistry');
  const { demandPackagePlaybackRanges } =
    await import('./packagePlaybackReadiness');
  const root = document.createElement('div'),
    video = document.createElement('video');
  root.append(video);
  video.src = 'blob:ranges';
  Object.defineProperty(video, 'readyState', { value: 4 });
  vi.mocked(getVideoJsPlayer).mockReturnValue({ el: () => root });
  const ranges = {
    failure: null,
    demand: vi.fn(),
    seek: vi.fn(),
    isReady: vi.fn(() => false),
  };
  const unbind = bindRangePlaybackClock(video, 'blob:ranges', ranges);
  const capture = { ...angles[0], playbackFormat: 'fragmented-mp4' as const };
  expect(isPackageMediaBuffering([capture], undefined, 15)).toBe(true);
  expect(ranges.demand).toHaveBeenLastCalledWith(5);
  demandPackagePlaybackRanges([capture], undefined, 17, true);
  expect(ranges.seek).toHaveBeenLastCalledWith(7);
  ranges.isReady.mockReturnValue(true);
  expect(isPackageMediaBuffering([capture], undefined, 17)).toBe(false);
  unbind();
});

it('holds a failed range transport until original-return changes the actual binding', async () => {
  const { bindRangePlaybackClock } =
    await import('../../shared/playbackRanges/rangePlaybackRegistry');
  const root = document.createElement('div'),
    video = document.createElement('video');
  root.append(video);
  video.src = 'blob:failed';
  Object.defineProperty(video, 'readyState', { value: 4 });
  vi.mocked(getVideoJsPlayer).mockReturnValue({ el: () => root });
  const unbind = bindRangePlaybackClock(video, 'blob:failed', {
    failure: Error('failed'),
    demand: vi.fn(),
    seek: vi.fn(),
    isReady: () => true,
  });
  expect(isPackageMediaBuffering(angles, undefined, 15)).toBe(true);
  video.src = 'file:///original.mp4';
  expect(isPackageMediaBuffering(angles, undefined, 15)).toBe(false);
  unbind();
});

it('credits only shared local progress on entering a hold, within the elapsed interval', () => {
  const players = [5.3, 6.2].map((time) => {
    const root = document.createElement('div');
    const video = document.createElement('video');
    root.append(video);
    Object.defineProperties(video, {
      currentSrc: { configurable: true, value: 'file:///media/clip.mp4' },
      currentTime: { configurable: true, value: time },
      paused: { value: false },
      readyState: { value: 2 },
    });
    return { el: () => root, video };
  });
  vi.mocked(getVideoJsPlayer).mockImplementation(
    (id) => players[id === 'video_0' ? 0 : 1],
  );
  const pair = [angles[0], angles[0]];
  const sync = { isAnalyzed: true, syncOffset: 1 };
  const progress = () => commonProgressBeforeHold(pair, sync, 15, 0.4);
  expect(progress()).toBeCloseTo(0.2);
  expect(measureDecodedProgress(pair, sync, 15, 0.4, 'starting')).toBeCloseTo(0.3);
  expect(measureDecodedProgress(pair, sync, 0, 0.4, 'starting')).toBeUndefined();
  expect(commonProgressBeforeHold(angles, undefined, 15, 0.1)).toBe(0.1);
  expect(commonProgressBeforeHold(angles, undefined, 2, 0.4)).toBe(0);
  Object.defineProperty(players[1].video, 'seeking', {
    configurable: true,
    value: true,
  });
  expect(progress()).toBe(0);
  expect(measureDecodedProgress(pair, sync, 15, 0.4, 'starting')).toBe(0);
  Object.defineProperty(players[1].video, 'seeking', { value: false });
  Object.defineProperty(players[1].video, 'currentSrc', {
    value: 'file:///previous.mp4',
  });
  expect(progress()).toBe(0);
});

it('keeps the primary playing during a short buffered secondary correction and then restores the hold', () => {
  const clock = vi.spyOn(performance, 'now');
  clock.mockReturnValue(500);
  try {
    const source = '/tmp/secondary.mp4';
    const makeAngle = (id: string, file: string): PackageMediaAngle => ({
      ...angles[0],
      id,
      clips: [{ ...angles[0].clips[0], source: file }],
    });
    const makeVideo = (file: string) => {
      const root = document.createElement('div');
      const video = document.createElement('video');
      root.append(video);
      Object.defineProperties(video, {
        currentSrc: { configurable: true, value: formatSource(file) },
        currentTime: { configurable: true, value: 4.83 },
        paused: { configurable: true, value: false },
        readyState: { configurable: true, value: 4 },
        buffered: {
          configurable: true,
          value: { length: 1, start: () => 0, end: () => 20 },
        },
      });
      return { root, video };
    };
    const primary = makeVideo('/tmp/primary.mp4');
    const secondary = makeVideo(source);
    const pair = [
      makeAngle('main', '/tmp/primary.mp4'),
      makeAngle('secondary', source),
    ];
    vi.mocked(getVideoJsPlayer).mockImplementation((id) => ({
      el: () => (id === 'video_0' ? primary.root : secondary.root),
    }));
    expect(runningLocalPrimaryTime(pair, undefined, 15)).toBeCloseTo(14.83);
    expect(runningLocalPrimaryTime([pair[0]], undefined, 15)).toBeUndefined();
    expect(runningLocalPrimaryTime([{...pair[0],playbackFormat:'fragmented-mp4'},pair[1]], undefined, 15)).toBeUndefined();
    expect(runningLocalPrimaryTime([makeAngle('other','/wrong.mp4'),pair[1]], undefined, 15)).toBeUndefined();
    noteLocalDriftSeek(secondary.video, 5);
    Object.defineProperties(secondary.video, {
      readyState: { configurable: true, value: 1 },
      seeking: { configurable: true, value: true },
    });
    expect(isPackageMediaBuffering(pair, undefined, 15)).toBe(false);
    // No exemption for a different media source or a timeline jump.
    expect(
      isPackageMediaBuffering(
        [pair[0], makeAngle('secondary', '/tmp/other.mp4')],
        undefined,
        15,
      ),
    ).toBe(true);
    expect(isPackageMediaBuffering(pair, undefined, 16)).toBe(true);
    // The primary is never exempt, even if its own correction was noted.
    noteLocalDriftSeek(primary.video, 5);
    Object.defineProperty(primary.video, 'readyState', {
      configurable: true,
      value: 1,
    });
    expect(isPackageMediaBuffering(pair, undefined, 15)).toBe(true);
    Object.defineProperty(primary.video, 'readyState', {
      configurable: true,
      value: 4,
    });
    clock.mockReturnValue(580);
    expect(isPackageMediaBuffering(pair, undefined, 15.08)).toBe(true);
    expect(localAnglesReadyAtHold(pair, undefined, 15.08)).toBe(false);
    Object.defineProperties(secondary.video, {
      seeking: {configurable: true, value: false},
      readyState: {configurable: true, value: 4},
      currentTime: {configurable: true, value: 5.08},
    });
    expect(localAnglesReadyAtHold(pair, undefined, 15.08)).toBe(true);
    expect(localAnglesReadyAtHold([{...pair[0], playbackFormat:'fragmented-mp4'}, pair[1]], undefined, 15.08)).toBe(false);
    expect(localAnglesReadyAtHold([pair[0], makeAngle('secondary','/other.mp4')], undefined, 15.08)).toBe(false);
    expect(localAnglesReadyAtHold(pair, undefined, 16)).toBe(false);
    clearLocalDriftSeek(secondary.video);
    expect(localAnglesReadyAtHold(pair, undefined, 15.08)).toBe(false);
    Object.defineProperties(secondary.video, {
      seeking: {configurable: true, value: true},
      readyState: {configurable: true, value: 1},
      currentTime: {configurable: true, value: 4.83},
    });
    clock.mockReturnValue(501);
    clearLocalDriftSeek(secondary.video);
    expect(isPackageMediaBuffering(pair, undefined, 15)).toBe(true);
    // No allowance if the source didn't have the sought interval buffered.
    Object.defineProperties(secondary.video, {
      readyState: { configurable: true, value: 4 },
      seeking: { configurable: true, value: false },
      buffered: {
        configurable: true,
        value: { length: 1, start: () => 0, end: () => 4.9 },
      },
    });
    noteLocalDriftSeek(secondary.video, 5);
    Object.defineProperty(secondary.video, 'readyState', {
      configurable: true,
      value: 1,
    });
    expect(isPackageMediaBuffering(pair, undefined, 15)).toBe(true);
  } finally {
    clock.mockRestore();
  }
});

it('uses the running media clock for one complete local clip when leaving fast-forward', () => {
  const clip = {
    ...angles[0].clips[0],
    source: '/tmp/single.mp4',
    timelineStartSeconds: 0,
    gapBeforeSeconds: 0,
    durationSeconds: 30,
  };
  const angle = { ...angles[0], clips: [clip] };
  const video = document.createElement('video');
  const container = document.createElement('div');
  container.append(video);
  Object.defineProperties(video, {
    currentSrc: { value: formatSource(clip.source) },
    currentTime: { value: 18.3 },
    readyState: { value: HTMLMediaElement.HAVE_ENOUGH_DATA },
    paused: { configurable: true, value: false },
    seeking: { configurable: true, value: false },
  });
  vi.mocked(getVideoJsPlayer).mockReturnValue({ el: () => container });
  expect(runningLocalPrimaryTime([angle], undefined, 18.8)).toBeCloseTo(18.3);
  const offset = { ...angle, clips: [{ ...clip, timelineStartSeconds: 2 }] };
  expect(runningLocalPrimaryTime([offset], undefined, 18.8)).toBeUndefined();
  const fragmented: PackageMediaAngle = { ...angle, playbackFormat: 'fragmented-mp4' };
  expect(runningLocalPrimaryTime([fragmented], undefined, 18.8)).toBeUndefined();
  Object.defineProperty(video, 'seeking', { value: true });
  expect(runningLocalPrimaryTime([angle], undefined, 18.8)).toBeUndefined();
  Object.defineProperty(video, 'seeking', { value: false });
  Object.defineProperty(video, 'paused', { value: true });
  expect(runningLocalPrimaryTime([angle], undefined, 18.8)).toBeUndefined();
});
