import type { PackageMediaClip } from '../../../../types/package/media';
import { resolveTimelineClip } from '../../../../types/package/clipTimeline';
import { captureMp4MimeType } from './mp4Codec';

const KEEP_BEHIND = 20;
const KEEP_AHEAD = 10;
const IO_TIMEOUT_MS = 15000;

/** One decoder/source per angle. Only nearby saved fragments are read into memory. */
export class CaptureMediaBuffer {
  private buffer: SourceBuffer | undefined;
  private disposed = false;
  private running = false;
  private updatePending = false;
  private clips: PackageMediaClip[] = [];
  private time = 0;
  private complete = false;
  private loaded = new Map<string, { start: number; end: number }>();
  private checkSlowRead?: () => void;
  private abort = new AbortController();

  constructor(
    private readonly source: MediaSource,
    private readonly read: (
      path: string,
      signal: AbortSignal,
    ) => Promise<ArrayBuffer>,
    private readonly onError: () => void,
  ) {
    source.addEventListener('sourceopen', this.pump);
  }

  update(clips: PackageMediaClip[], time: number, complete = false): void {
    this.complete = complete;
    this.clips = clips;
    this.time = Math.max(0, time);
    this.checkSlowRead?.();
    this.updatePending = true;
    this.pump();
  }

  private operation(action: () => void): Promise<void> {
    const buffer = this.buffer;
    if (!buffer || this.disposed) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => failure(), IO_TIMEOUT_MS);
      const cleanup = (): void => {
        clearTimeout(timer);
        buffer.removeEventListener('updateend', success);
        buffer.removeEventListener('error', failure);
        this.abort.signal.removeEventListener('abort', failure);
      };
      const success = (): void => {
        cleanup();
        resolve();
      };
      const failure = (): void => {
        cleanup();
        reject(new Error('Media buffer interrupted'));
      };
      buffer.addEventListener('updateend', success, { once: true });
      buffer.addEventListener('error', failure, { once: true });
      this.abort.signal.addEventListener('abort', failure, { once: true });
      try {
        action();
      } catch (error) {
        cleanup();
        reject(error);
      }
    });
  }

  private pump = (): void => {
    if (this.running || this.disposed || this.source.readyState === 'closed')
      return;
    this.running = true;
    this.updatePending = false;
    void this.fill()
      .catch(() => {
        if (!this.disposed) {
          this.dispose();
          this.onError();
        }
      })
      .finally(() => {
        this.running = false;
        // A saved fragment or seek can arrive while read/append is awaiting I/O.
        // Drain the latest request now instead of discarding it until the next timer.
        if (this.updatePending) this.pump();
      });
  };

  private async readFragment(clip: PackageMediaClip): Promise<ArrayBuffer> {
    const cancel = new AbortController();
    const signal = AbortSignal.any([cancel.signal, this.abort.signal]);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await new Promise<ArrayBuffer>((resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error('Recorded fragment read timed out')),
          IO_TIMEOUT_MS,
        );
        this.read(clip.source, signal).then(resolve, reject);
        // Only absolute on-device paths from the recorder. Never issue an
        // additional network request or repeat a read during paused review.
        if (
          this.complete ||
          clip.sourceKind !== 'local' ||
          !/^(?:\/(?![\\/])|[A-Za-z]:[\\/])/.test(clip.source)
        )
          return;
        const startedAt = performance.now();
        const initialTime = this.time;
        this.checkSlowRead = () => {
          const ahead = clip.timelineStartSeconds - this.time;
          if (
            this.complete ||
            signal.aborted ||
            this.time <= initialTime ||
            ahead < 0 ||
            ahead > 3 ||
            performance.now() - startedAt < 1000
          )
            return;
          // One pending local read can block every later append. Race one
          // more read of the same immutable segment against the original.
          this.checkSlowRead = undefined;
          this.read(clip.source, signal).then(resolve, () => {
            // A failed speculative read must not cancel the original.
          });
        };
      });
    } finally {
      this.checkSlowRead = undefined;
      clearTimeout(timer);
      cancel.abort();
    }
  }

  private async fill(): Promise<void> {
    const time = this.time;
    // Seeking must use the whole saved timeline, not only the nearby buffer.
    // A truncated duration can clamp a seek to data that eviction then removes.
    const duration = this.clips.reduce(
      (end, clip) =>
        Math.max(end, clip.timelineStartSeconds + (clip.durationSeconds ?? 2)),
      0,
    );
    if (
      this.source.readyState === 'open' &&
      duration > 0 &&
      (!Number.isFinite(this.source.duration) ||
        this.source.duration < duration)
    )
      this.source.duration = duration;
    // A discontinuous seek releases old data before requesting another interval.
    if (this.buffer?.buffered.length) {
      const end = this.buffer.buffered.end(this.buffer.buffered.length - 1);
      const start = this.buffer.buffered.start(0);
      if (time < start - 1 || time > end + 1) {
        await this.operation(() => this.buffer?.remove(0, end + 1));
        this.loaded.clear();
      } else if (start < time - KEEP_BEHIND - 4) {
        const cutoff = Math.max(0, time - KEEP_BEHIND);
        await this.operation(() => this.buffer?.remove(0, cutoff));
        for (const [id, interval] of this.loaded)
          if (interval.start < cutoff) this.loaded.delete(id);
      }
    }
    if (this.buffer?.buffered.length) {
      const end = this.buffer.buffered.end(this.buffer.buffered.length - 1);
      if (end > time + KEEP_AHEAD + 4) {
        const cutoff = time + KEEP_AHEAD + 2;
        await this.operation(() => this.buffer?.remove(cutoff, end + 1));
        for (const [id, interval] of this.loaded)
          if (interval.end > cutoff) this.loaded.delete(id);
      }
    }
    const active = resolveTimelineClip(this.clips, time);
    const from = active?.clip.timelineStartSeconds ?? time;
    // Snapshot iteration is bounded by time, including a real gap after reconnect.
    const candidates = this.clips.filter(
      (clip) =>
        clip.timelineStartSeconds >= from &&
        clip.timelineStartSeconds <= time + KEEP_AHEAD,
    );
    for (const clip of candidates) {
      if (this.disposed || Math.abs(this.time - time) > KEEP_AHEAD) return;
      if (this.loaded.has(clip.id)) continue;
      const data = await this.readFragment(clip);
      if (this.disposed) return;
      if (!this.buffer) {
        const mime = captureMp4MimeType(data);
        if (!MediaSource.isTypeSupported(mime))
          throw new Error('Unsupported capture codec');
        this.buffer = this.source.addSourceBuffer(mime);
      }
      const start = clip.timelineStartSeconds;
      const end = start + (clip.durationSeconds ?? 2);
      this.buffer.timestampOffset = start;
      this.buffer.appendWindowStart = 0;
      // CSV boundaries describe video packets. Cropping AAC at those timestamps
      // drops a whole audio frame and creates a hole at every fragment boundary.
      // Preserve complete packets; MSE splices overlapping frames on the next append.
      this.buffer.appendWindowEnd = Infinity;
      await this.operation(() => this.buffer?.appendBuffer(data));
      this.loaded.set(clip.id, { start, end });
    }
    const last = this.clips.at(-1);
    if (
      this.complete &&
      last &&
      this.loaded.has(last.id) &&
      this.source.readyState === 'open'
    )
      this.source.endOfStream();
  }

  dispose(): void {
    this.disposed = true;
    this.abort.abort();
    this.source.removeEventListener('sourceopen', this.pump);
    if (this.buffer?.updating && this.source.readyState === 'open')
      this.buffer.abort();
    this.loaded.clear();
  }
}
