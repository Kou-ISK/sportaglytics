/* @vitest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useSyncPlayback } from './useSyncPlayback';
import { notifyPlayerBinding } from '../../../../shared/videojs/primaryBinding';
import { getVideoJsPlayer } from '../../../../shared/videojs/videoJsAdapter';

vi.mock('../../../../shared/videojs/videoJsAdapter', async (original) => ({
  ...(await original<
    typeof import('../../../../shared/videojs/videoJsAdapter')
  >()),
  getVideoJsPlayer: vi.fn(),
}));

it('attaches a clock after Play and releases the second angle at its offset', () => {
  const player = {
    currentTime: () => 3,
    on: vi.fn(),
    off: vi.fn(),
  };
  const { result, unmount } = renderHook(() =>
    useSyncPlayback({
      videoList: ['primary', 'other'],
      isVideoPlaying: true,
      forceUpdateKey: 0,
      syncData: { isAnalyzed: true, syncOffset: -2 },
    }),
  );
  expect(result.current.blockPlayStates).toEqual([false, true]);
  vi.mocked(getVideoJsPlayer).mockReturnValue(player);
  act(() => notifyPlayerBinding('video_1'));
  expect(player.on).not.toHaveBeenCalled();
  act(() => notifyPlayerBinding('video_0'));
  expect(player.on).toHaveBeenCalledWith('timeupdate', expect.any(Function));
  act(() => player.on.mock.calls[0][1]());
  expect(result.current.adjustedCurrentTimes).toEqual([3, 1]);
  expect(result.current.blockPlayStates).toEqual([false, false]);
  vi.mocked(getVideoJsPlayer).mockReturnValue(undefined);
  act(() => notifyPlayerBinding('video_0'));
  expect(player.off).toHaveBeenCalledTimes(player.on.mock.calls.length);
  unmount();
});
