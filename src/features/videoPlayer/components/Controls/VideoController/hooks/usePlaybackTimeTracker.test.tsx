// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { usePlaybackTimeTracker } from './usePlaybackTimeTracker';

it('uses each exact package tick once and hands back the final value to the local clock', () => {
  const params = {
    videoList: [],
    isVideoPlaying: true,
    maxSec: 40,
    getExistingPlayer: vi.fn(),
    lastManualSeekTimestamp: { current: 0 },
    safeSetCurrentTime: vi.fn(),
  };
  const readings: number[] = [];
  const hook = renderHook(
    ({ time }: { time: number | undefined }) => {
      const state = usePlaybackTimeTracker({
        ...params,
        timelineClockTime: time,
      });
      readings.push(state.videoTime);
      return state;
    },
    { initialProps: { time: 0 as number | undefined } },
  );
  const ticks = [0.016, 0.033, 0.05, 10.1, 2.75];
  for (const time of ticks) hook.rerender({ time });
  expect(readings).toEqual([0, ...ticks]);
  expect(params.safeSetCurrentTime).not.toHaveBeenCalled();
  hook.rerender({ time: undefined });
  expect(hook.result.current.videoTime).toBe(2.75);
  act(() => hook.result.current.setVideoTime(3.25));
  expect(hook.result.current.videoTime).toBe(3.25);
  hook.unmount();
});
