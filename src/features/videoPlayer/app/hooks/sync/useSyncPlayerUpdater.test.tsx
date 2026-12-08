// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSyncPlayerUpdater } from './useSyncPlayerUpdater';

const { primary, secondary, seek } = vi.hoisted(() => ({
  primary: { pause: vi.fn(), play: vi.fn() },
  secondary: { pause: vi.fn(), play: vi.fn() },
  seek: vi.fn(),
}));

vi.mock('../../../shared/videojs/videoJsAdapter', () => ({
  getVideoJsPlayer: (id: string) => id === 'video_0' ? primary : secondary,
  getVideoJsPlayerCurrentTime: () => 4,
  setVideoJsPlayerCurrentTime: seek,
}));

const sync = { syncOffset: 1.25, isAnalyzed: true };

function setup() {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  const hook = renderHook(({ videos }) => useSyncPlayerUpdater({ videoList: videos }),
    { initialProps: { videos: ['video-a', 'video-b'] } });
  const flush = async (pending: Promise<void>) => {
    await act(async () => {
      for (const frame of frames.splice(0)) frame(0);
      await pending;
    });
  };
  return { hook, flush };
}

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('sync refresh transport', () => {
  it('positions both angles without issuing play or pause commands', async () => {
    const { hook, flush } = setup();
    await flush(hook.result.current.forceUpdateVideoPlayers(sync));
    expect(seek.mock.calls).toEqual([[primary, 4], [secondary, 5.25]]);
    expect(hook.result.current.playerForceUpdateKey).toBe(1);
    for (const player of [primary, secondary]) {
      expect(player.play).not.toHaveBeenCalled();
      expect(player.pause).not.toHaveBeenCalled();
    }
  });

  it('ignores superseded and stale document refreshes', async () => {
    const { hook, flush } = setup();
    const old = hook.result.current.forceUpdateVideoPlayers(sync);
    const latest = hook.result.current.forceUpdateVideoPlayers({ ...sync, syncOffset: 2 });
    await flush(Promise.all([old, latest]).then(() => {}));
    expect(seek.mock.calls).toEqual([[primary, 4], [secondary, 6]]);
    const pending = hook.result.current.forceUpdateVideoPlayers(sync);
    hook.rerender({ videos: ['new-a', 'new-b'] });
    await flush(pending);
    expect(seek).toHaveBeenCalledTimes(2);
    expect(hook.result.current.playerForceUpdateKey).toBe(1);
  });
});
