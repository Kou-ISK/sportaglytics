/* @vitest-environment jsdom */
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { getVideoJsPlayer } from '../../../../shared/videojs/videoJsAdapter';
import { useVideoJsTechReady } from './useVideoJsTechReady';

const { engine, release, pending, register, imported } = vi.hoisted(() => {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  return {
    engine: Object.assign(vi.fn(), { getPlayer: vi.fn() }),
    release: () => finish(),
    pending,
    register: vi.fn(),
    imported: vi.fn(),
  };
});
vi.mock('video.js', async () => {
  imported();
  await pending;
  return { default: engine };
});
vi.mock('./youtubeTech', () => ({ registerYouTubeTech: register }));

it('keeps reads inert and shares the cold import across switches and both angles', async () => {
  expect(getVideoJsPlayer('video_0')).toBeUndefined();
  expect(imported).not.toHaveBeenCalled();
  const online = renderHook(() =>
    useVideoJsTechReady('video/youtube', 'remote'),
  );
  await waitFor(() => expect(imported).toHaveBeenCalledOnce());
  expect(online.result.current).toBeUndefined();
  online.unmount();
  const local = renderHook(() => [
    useVideoJsTechReady('video/mp4', 'one'),
    useVideoJsTechReady('video/mp4', 'two'),
  ]);
  expect(local.result.current).toEqual([undefined, undefined]);
  await act(async () => {
    release();
  });
  await waitFor(() => expect(local.result.current).toEqual([engine, engine]));
  expect(imported).toHaveBeenCalledOnce();
  expect(register).not.toHaveBeenCalled();
  expect(engine).not.toHaveBeenCalled();
  const player = { play: vi.fn() };
  engine.getPlayer.mockReturnValue(player);
  expect(getVideoJsPlayer('video_0')).toBe(player);
  local.unmount();
});
