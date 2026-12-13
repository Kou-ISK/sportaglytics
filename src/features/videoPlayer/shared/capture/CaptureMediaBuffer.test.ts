import { afterEach, expect, it, vi } from 'vitest';
import type { PackageMediaClip } from '../../../../types/package/media';
import { CaptureMediaBuffer } from './CaptureMediaBuffer';
vi.mock('./mp4Codec', () => ({
  captureMp4MimeType: () => 'video/mp4; codecs="avc1.640028"',
}));
afterEach(() => vi.unstubAllGlobals());

class BufferFixture extends EventTarget {
  start = 0;
  end = 0;
  timestampOffset = 0;
  appendWindowStart = 0;
  appendWindowEnd = Infinity;
  updating = false;
  get buffered(): TimeRanges {
    return {
      length: this.end > this.start ? 1 : 0,
      start: () => this.start,
      end: () => this.end,
    };
  }
  appendBuffer(): void {
    if (!this.end) this.start = this.timestampOffset;
    this.end = Math.max(this.end, this.timestampOffset + 2);
    queueMicrotask(() => this.dispatchEvent(new Event('updateend')));
  }
  remove(start: number, end: number): void {
    if (start === 0) this.start = Math.min(end, this.end);
    queueMicrotask(() => this.dispatchEvent(new Event('updateend')));
  }
}
const setup = (): { source: MediaSource; buffer: BufferFixture } => {
  const buffer = new BufferFixture();
  const source = Object.assign(new EventTarget(), {
    readyState: 'open',
    duration: 0,
    addSourceBuffer: () => buffer,
  });
  vi.stubGlobal('MediaSource', { isTypeSupported: () => true });
  // The fixture implements exactly the MediaSource subset owned by this adapter.
  return { source: source as unknown as MediaSource, buffer };
};
const clips: PackageMediaClip[] = Array.from({ length: 10000 }, (_, index) => ({
  id: String(index),
  source: `media/${index}.mp4`,
  sourceKind: 'local',
  timelineStartSeconds: index * 2,
  durationSeconds: 2,
  gapBeforeSeconds: 0,
}));
it('reads only the nearby interval of a long recording, evicts old data, and reloads past reviews', async () => {
  const { source, buffer } = setup();
  const read = vi.fn(
    async (_path: string, _signal: AbortSignal) => new ArrayBuffer(8),
  );
  const error = vi.fn();
  const controller = new CaptureMediaBuffer(source, read, error);
  controller.update(clips, 120);
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(6));
  expect(read.mock.calls.map((call) => call[0])).toEqual(
    clips.slice(60, 66).map((clip) => clip.source),
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  controller.update(clips, 200);
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(12));
  expect(buffer.start).toBeGreaterThanOrEqual(130);
  await new Promise((resolve) => setTimeout(resolve, 0));
  controller.update(clips, 10);
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(18));
  expect(error).not.toHaveBeenCalled();
  controller.dispose();
  controller.update(clips, 300);
  expect(read).toHaveBeenCalledTimes(18);
});
it('reports read/append failure once without continuing allocation', async () => {
  const { source } = setup();
  const error = vi.fn();
  const read = vi.fn(async () => {
    throw new Error('unavailable');
  });
  const controller = new CaptureMediaBuffer(source, read, error);
  controller.update(clips, 0);
  await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(1));
  controller.update(clips, 20);
  expect(read).toHaveBeenCalledTimes(1);
});

it('drains a newer saved fragment immediately when it arrives during an in-flight read', async () => {
  const { source, buffer } = setup();
  let release: (data: ArrayBuffer) => void = () => {};
  const read = vi.fn(
    (_path: string, _signal: AbortSignal) =>
      new Promise<ArrayBuffer>((resolve) => {
        release = resolve;
      }),
  );
  const controller = new CaptureMediaBuffer(source, read, vi.fn());
  controller.update(clips.slice(0, 1), 0);
  expect(read).toHaveBeenCalledTimes(1);
  // The producer has already saved the next segment; no additional timer tick follows.
  controller.update(clips.slice(0, 2), 1.82);
  release(new ArrayBuffer(8));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(buffer.end).toBe(2);
  expect(read.mock.calls.map((call) => call[0])).toEqual([
    'media/0.mp4',
    'media/1.mp4',
  ]);
  release(new ArrayBuffer(8));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(buffer.end).toBe(4);
  controller.dispose();
});

it('coalesces updates during a read and never starts a second read concurrently', async () => {
  const { source, buffer } = setup();
  let release: (data: ArrayBuffer) => void = () => {};
  const read = vi.fn(
    (_path: string, _signal: AbortSignal) =>
      new Promise<ArrayBuffer>((resolve) => {
        release = resolve;
      }),
  );
  const controller = new CaptureMediaBuffer(source, read, vi.fn());
  controller.update(clips.slice(0, 1), 0);
  controller.update(clips.slice(0, 2), 0.5);
  controller.update(clips.slice(0, 3), 1.82);
  expect(read).toHaveBeenCalledTimes(1);
  release(new ArrayBuffer(8));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(read).toHaveBeenCalledTimes(2);
  release(new ArrayBuffer(8));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(read.mock.calls.map((call) => call[0])).toEqual([
    'media/0.mp4',
    'media/1.mp4',
    'media/2.mp4',
  ]);
  release(new ArrayBuffer(8));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(buffer.end).toBe(6);
  controller.dispose();
});

it('discards pending updates when disposed during an in-flight read', async () => {
  const { source, buffer } = setup();
  let release: (data: ArrayBuffer) => void = () => {};
  const read = vi.fn(
    (_path: string, _signal: AbortSignal) =>
      new Promise<ArrayBuffer>((resolve) => {
        release = resolve;
      }),
  );
  const error = vi.fn();
  const controller = new CaptureMediaBuffer(source, read, error);
  controller.update(clips.slice(0, 1), 0);
  controller.update(clips.slice(0, 2), 1.82);
  controller.dispose();
  release(new ArrayBuffer(8));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(read).toHaveBeenCalledTimes(1);
  expect(buffer.end).toBe(0);
  expect(error).not.toHaveBeenCalled();
});

it('drains a saved fragment after a held SourceBuffer updateend without overlapping appends', async () => {
  const { source, buffer } = setup();
  const append = vi.spyOn(buffer, 'appendBuffer').mockImplementationOnce(() => {
    buffer.end = 2;
    buffer.updating = true;
  });
  const read = vi.fn(async () => new ArrayBuffer(8));
  const error = vi.fn();
  const controller = new CaptureMediaBuffer(source, read, error);
  controller.update(clips.slice(0, 1), 0);
  await vi.waitFor(() => expect(append).toHaveBeenCalledTimes(1));
  controller.update(clips.slice(0, 2), 1.82);
  expect(read).toHaveBeenCalledTimes(1);
  expect(append).toHaveBeenCalledTimes(1);
  buffer.updating = false;
  buffer.dispatchEvent(new Event('updateend'));
  await vi.waitFor(() => expect(append).toHaveBeenCalledTimes(2));
  expect(read).toHaveBeenCalledTimes(2);
  expect(buffer.end).toBe(4);
  expect(error).not.toHaveBeenCalled();
  controller.dispose();
});

it('publishes the full saved duration before reading the first nearby fragment', async () => {
  const { source } = setup();
  const read = vi.fn(async () => {
    expect(source.duration).toBe(20000);
    return new ArrayBuffer(8);
  });
  const controller = new CaptureMediaBuffer(source, read, vi.fn());
  controller.update(clips, 0);
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(6));
  controller.dispose();
});

it('signals the saved end only after the final append and permits seeking back after EOS', async () => {
  const { source } = setup();
  const end = vi.fn(() => Object.assign(source, { readyState: 'ended' }));
  Object.assign(source, { endOfStream: end });
  const read = vi.fn(async () => new ArrayBuffer(8));
  const controller = new CaptureMediaBuffer(source, read, vi.fn());
  controller.update(clips.slice(0, 100), 196, false);
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  expect(end).not.toHaveBeenCalled();
  controller.update(clips.slice(0, 100), 196, true);
  await vi.waitFor(() => expect(end).toHaveBeenCalledTimes(1));
  controller.update(clips.slice(0, 100), 0, true);
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(8));
  controller.dispose();
});

it('does not assign duration after EOS adjusts it to the actual sample end', async () => {
  const { source } = setup();
  let duration = 0;
  Object.defineProperty(source, 'duration', {
    get: () => duration,
    set: (value: number) => {
      if (source.readyState !== 'open')
        throw new DOMException('not open', 'InvalidStateError');
      duration = value;
    },
  });
  Object.assign(source, {
    endOfStream: () => {
      duration += 0.021;
      Object.assign(source, { readyState: 'ended' });
    },
  });
  const error = vi.fn();
  const controller = new CaptureMediaBuffer(
    source,
    async () => new ArrayBuffer(8),
    error,
  );
  controller.update(clips.slice(0, 1), 0, true);
  await vi.waitFor(() => expect(source.readyState).toBe('ended'));
  controller.update(clips.slice(0, 1), 0, true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(error).not.toHaveBeenCalled();
  expect(source.duration).toBe(2.021);
  controller.dispose();
});

it('never shrinks a live duration already extended by appended audio samples', async () => {
  const { source, buffer } = setup();
  let duration = 0;
  Object.defineProperty(source, 'duration', {
    get: () => duration,
    set: (value: number) => {
      if (value < duration)
        throw new DOMException(
          'cannot trim buffered sample',
          'InvalidStateError',
        );
      duration = value;
    },
  });
  const append = buffer.appendBuffer.bind(buffer);
  buffer.appendBuffer = () => {
    append();
    duration = 2.05;
  };
  const error = vi.fn();
  const controller = new CaptureMediaBuffer(
    source,
    async () => new ArrayBuffer(8),
    error,
  );
  controller.update(clips.slice(0, 1), 0, false);
  await vi.waitFor(() => expect(source.duration).toBe(2.05));
  controller.update(clips.slice(0, 1), 0, false);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(error).not.toHaveBeenCalled();
  controller.dispose();
});

it.each([
  ['live disk', false, '/media/next.mp4', true],
  ['finished recording', true, '/media/next.mp4', false],
  ['remote', false, 'https://example.invalid/next.mp4', false],
  ['network share', false, '\\\\server\\media\\next.mp4', false],
] as const)(
  'bounds a delayed read at the live edge: %s',
  async (_, complete, path, recover) => {
    vi.useFakeTimers();
    const { source, buffer } = setup();
    const append = vi.spyOn(buffer, 'appendBuffer');
    const error = vi.fn();
    const input = [clips[0], { ...clips[1], source: path }];
    Object.assign(source, { endOfStream: vi.fn() });
    const read = vi.fn(
      async (_path: string, _signal: AbortSignal) => new ArrayBuffer(8),
    );
    const controller = new CaptureMediaBuffer(source, read, error);
    try {
      controller.update(input.slice(0, 1), 0, complete);
      await vi.advanceTimersByTimeAsync(0);
      let release = () => {};
      read.mockImplementationOnce(
        () =>
          new Promise<ArrayBuffer>((resolve) => {
            release = () => resolve(new ArrayBuffer(8));
          }),
      );
      controller.update(input, 0.25, complete);
      await vi.advanceTimersByTimeAsync(1100);
      controller.update(input, 1.35, complete);
      controller.update(input, 1.4, complete);
      await vi.advanceTimersByTimeAsync(0);
      expect(read).toHaveBeenCalledTimes(recover ? 3 : 2);
      if (recover) {
        expect(read.mock.calls[1][1].aborted).toBe(true);
        expect(buffer.end).toBe(4);
      }
      release();
      await vi.advanceTimersByTimeAsync(0);
      expect(append).toHaveBeenCalledTimes(2);
      expect(error).not.toHaveBeenCalled();
    } finally {
      controller.dispose();
      vi.useRealTimers();
    }
  },
);
