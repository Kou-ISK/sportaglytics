import type { MediaTimeline } from '../../../shared/media/mediaTimeline';
import { resolveMediaTime } from '../../../shared/media/mediaTimeline';
import { TimelineVideoAdapter } from './TimelineVideoAdapter';

// A single package clock. Freeze every camera while any member needs a
// seek or a replacement. Never advance by wall time through missing media.
export function parallelClock(
  videos: HTMLVideoElement[],
  timelines: MediaTimeline[],
  start: number,
  end: number,
  publish: (time: number, playing: boolean, ready: boolean) => void,
  fail: () => void,
) {
  const views = timelines.map((t, i) => new TimelineVideoAdapter(videos[i], t));
  let time = start;
  let playing = false;
  let frame = 0;
  let running = false;
  let lastProgress = performance.now();
  let stopped = false;
  let generation = 0;
  function pause() {
    running = false;
    generation++;
    for (const v of videos) v.pause();
  }
  function dispose() {
    stopped = true;
    cancelAnimationFrame(frame);
    pause();
    for (const view of views) view.dispose();
  }
  function abort() {
    if (stopped) return;
    dispose();
    fail();
  }
  function tick() {
    if (stopped) return;
    try {
      if (running) {
        // ended describes the resource mounted at the previous frame,
        // even if the observed leader has already crossed that boundary.
        const mountedTime = time;
        const leader = views[0].observedTime(mountedTime);
        if (leader !== null && leader > time) {
          time = Math.min(leader, end);
          lastProgress = performance.now();
        }
        // Allow a follower to reach the end of its own file one frame
        // before the leader. Hand off to the adjacent clip in package time.
        for (const view of views) {
          if (!view.video.ended) continue;
          const media = resolveMediaTime(view.timeline, mountedTime);
          if (!media) continue;
          const until = Math.min(end, media.globalEnd);
          if (until - time > 0.15) throw Error('Unexpected early end');
          time = Math.max(time, until);
          pause();
        }
      }
      if (time >= end && playing) {
        playing = false;
        pause();
      }
      const ready = views
        .map((view) => view.sync(time, playing))
        .every(Boolean);
      if (!ready && running) pause();
      if (playing && ready && !running) {
        running = true;
        const token = ++generation;
        void Promise.all(videos.map((v) => v.play())).catch(() => {
          if (generation === token) abort();
        });
      }
      if ((!ready || playing) && performance.now() - lastProgress > 15000)
        throw Error('No progress');
      if (!playing && ready) lastProgress = performance.now();
      publish(time, playing, ready);
      frame = requestAnimationFrame(tick);
    } catch {
      abort();
    }
  }
  frame = requestAnimationFrame(tick);
  function seek(target: number) {
    pause();
    time = Math.max(start, Math.min(end, target));
    lastProgress = performance.now();
    for (const view of views) view.invalidatePosition();
  }
  return {
    dispose,
    seek,
    toggle() {
      if (time >= end) seek(start);
      playing = !playing;
      if (!playing) pause();
      lastProgress = performance.now();
    },
  };
}
