/* @vitest-environment jsdom */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { beginReversePauseHandoff } from '../../../../../../shared/media/reversePauseHandoff';
import { useMediaTimeSync } from './useMediaTimeSync';
import { useVideoReversePlayback } from '../../../../app/hooks/useVideoReversePlayback';

afterEach(cleanup);
function fixture() {
  const model = { local: 20, source: 'file:///angle.mp4', pending: false };
  const writes: number[] = [];
  const listeners = new Map<string, () => void>();
  const playerRef = {
    current: {
      currentTime(t?: number) {
        if (t !== undefined) {
          writes.push(t);
          model.local = t;
        }
        return model.local;
      },
      currentSrc: () => model.source,
      seeking: () => model.pending,
      duration: () => 120,
      on: (key: string, fn: () => void) => listeners.set(key, fn),
      off: (key: string) => listeners.delete(key),
    },
  };
  const view = renderHook(
    ({ time, playing }) => useMediaTimeSync(playerRef, true, time, playing),
    { initialProps: { time: 20, playing: true } },
  );
  model.local = 20.16; // Presented forward image has advanced past React's clock.
  return { view, writes, model, listeners };
}
function exact(time: number) {
  window.dispatchEvent(
    new CustomEvent('video-seek-start', { detail: { time, reverse: true } }),
  );
}
it('two rolling local angles skip the obsolete pause seek but both apply the first reverse target', () => {
  const angles = [fixture(), fixture()];
  const signal = beginReversePauseHandoff();
  for (const a of angles) a.view.rerender({ time: 20, playing: false });
  expect(angles.map((a) => a.writes)).toEqual([[], []]);
  exact(19.9);
  for (const a of angles) a.view.rerender({ time: 19.9, playing: false });
  expect(angles.map((a) => a.writes)).toEqual([[19.9], [19.9]]);
  signal.abort();
});
it('a release before the first reverse seek restores an ordinary exact pause', async () => {
  const f = fixture();
  const signal = beginReversePauseHandoff();
  f.view.rerender({ time: 20, playing: false });
  expect(f.writes).toEqual([]);
  await act(async () => signal.abort());
  expect(f.writes).toEqual([20]);
});
it('a later owner beats a deferred short-release sync, including a near-equal target', async () => {
  const f = fixture();
  const signal = beginReversePauseHandoff();
  f.view.rerender({ time: 20, playing: false });
  await act(async () => {
    signal.abort();
    exact(19.999);
  });
  f.view.rerender({ time: 19.999, playing: false });
  expect(f.writes).toEqual([19.999]);
});
it('a clip load during handoff immediately restores synchronization to the new source', () => {
  const f = fixture();
  const signal = beginReversePauseHandoff();
  f.model.source = 'file:///next.mp4';
  f.model.local = 0;
  f.listeners.get('loadstart')?.();
  f.view.rerender({ time: 18, playing: false });
  expect(f.writes).toEqual([18]);
  signal.abort();
});
it('plain pause still aligns immediately and an unmounted player cannot be touched by release', async () => {
  const f = fixture();
  f.view.rerender({ time: 20, playing: false });
  expect(f.writes).toEqual([20]);
  f.view.rerender({ time: 20, playing: true });
  const signal = beginReversePauseHandoff();
  f.model.local = 20.15;
  f.view.rerender({ time: 20, playing: false });
  f.view.unmount();
  await act(async () => signal.abort());
  expect(f.writes).toEqual([20]);
});
it.each([
  [2, 6, 0],
  [2, 4, 1],
  [1, 6, 0],
  [1, 4, 1],
  [3, 6, 1],
])(
  'routes the handoff for qualified single and dual-angle 6× HTML (%i angles, %i×)',
  async (count, rate, expectedWrites) => {
    const f = fixture();
    const videos = Array.from(
      { length: count },
      (_, i) => 'angle' + i + '.mp4',
    );
    const onPause = vi.fn();
    const transport = renderHook(() =>
      useVideoReversePlayback({
        currentTime: 20,
        videoList: videos,
        onPause,
        onSeek: vi.fn(),
      }),
    );
    act(() => transport.result.current.startReversePlayback(rate as 4 | 6));
    f.view.rerender({ time: 20, playing: false });
    expect(f.writes).toHaveLength(expectedWrites);
    await act(async () => transport.result.current.finishReversePlayback());
    expect(onPause).toHaveBeenCalled();
    expect(f.writes).toEqual([20]);
  },
);

it.each([0.2, 119.8])(
  'preserves pause alignment near the media edge %s',
  async (clock) => {
    const f = fixture();
    f.view.rerender({ time: clock, playing: true });
    f.writes.length = 0;
    f.model.local = clock + 0.15;
    const signal = beginReversePauseHandoff();
    f.view.rerender({ time: clock, playing: false });
    expect(f.writes).toEqual([clock]);
    await act(async () => signal.abort());
  },
);
