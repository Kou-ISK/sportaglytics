// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { PackageMediaAngle } from '../../../../types/package/media';
import { useCaptureMediaSource } from './useCaptureMediaSource';

const update = vi.hoisted(() => vi.fn());
vi.mock('./CaptureMediaBuffer', () => ({
  CaptureMediaBuffer: class {
    update = update;
    dispose = vi.fn();
  },
}));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('delivers saved fragments before the next playback poll without replacing the live source', () => {
  vi.useFakeTimers();
  const createObjectURL = vi.fn(() => 'blob:live');
  const revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
  vi.stubGlobal('MediaSource', class {});
  const angle = (count: number): PackageMediaAngle => ({
    id: 'one',
    name: 'A',
    sourceKind: 'local',
    playbackFormat: 'fragmented-mp4',
    clips: Array.from({ length: count }, (_, i) => ({
      id: String(i),
      source: 'clip' + i,
      sourceKind: 'local',
      durationSeconds: 2,
      timelineStartSeconds: i * 2,
      gapBeforeSeconds: 0,
    })),
  });
  const { rerender, unmount } = renderHook(
    ({ count, time, complete }) =>
      useCaptureMediaSource(angle(count), time, complete),
    { initialProps: { count: 1, time: 1.8, complete: false } },
  );
  expect(update).toHaveBeenCalledTimes(1);
  act(() => vi.advanceTimersByTime(200));
  update.mockClear();
  rerender({ count: 1, time: 1.9, complete: false });
  expect(update).not.toHaveBeenCalled();
  rerender({ count: 2, time: 1.91, complete: false });
  expect(update).toHaveBeenCalledWith(angle(2).clips, 1.91, false);
  rerender({ count: 3, time: 1.92, complete: false });
  expect(update).toHaveBeenLastCalledWith(angle(3).clips, 1.92, false);
  rerender({ count: 3, time: 1.93, complete: true });
  expect(update).toHaveBeenLastCalledWith(angle(3).clips, 1.93, true);
  expect(createObjectURL).toHaveBeenCalledTimes(1);
  expect(revokeObjectURL).not.toHaveBeenCalled();
  unmount();
  update.mockClear();
  act(() => vi.advanceTimersByTime(400));
  expect(update).not.toHaveBeenCalled();
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:live');
});
