import assert from 'node:assert/strict';

// Recreate the observed clock discrepancies on the playing, muted local angle.
// Only its reported clock and its 42 ms post-seek readiness dip are synthetic.
export async function verifyBufferedSecondaryStep(page, offset, slip) {
  await page.waitForFunction((offset) => {
    const a = document.querySelector('#video_0 video');
    const b = document.querySelector('#video_1 video');
    return a && b && !a.paused && !b.paused && !a.seeking && !b.seeking &&
      a.readyState >= 3 && b.readyState >= 3 && b.muted && b.playbackRate === 1 &&
      b.currentSrc.startsWith('file:') && Math.abs(a.currentTime + offset - b.currentTime) < 0.12;
  }, offset, { timeout: 8000 });
  const result = await page.evaluate(async ({ offset, slip }) => {
    const a = document.querySelector('#video_0 video');
    const b = document.querySelector('#video_1 video');
    const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
    const ready = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'readyState');
    const clockOffset = b.currentTime - (a.currentTime + offset - slip);
    const steps = [];
    const writes = [];
    let pauses = 0;
    let recoveringUntil = -Infinity;
    const pause = () => { pauses++; };
    a.addEventListener('pause', pause);
    b.addEventListener('pause', pause);
    Object.defineProperties(b, {
      currentTime: {
        configurable: true,
        get() { return time.get.call(this) - clockOffset; },
        set(value) {
          steps.push(value - this.currentTime);
          if (writes.length < 8) writes.push({
            lag: a.currentTime + offset - this.currentTime,
            ready: ready.get.call(this),
            seeking: this.seeking,
            paused: this.paused,
            bufferedAhead: this.buffered.length
              ? this.buffered.end(this.buffered.length - 1) - value : 0,
          });
          recoveringUntil = performance.now() + 42;
          time.set.call(this, value + clockOffset);
        },
      },
      readyState: {
        configurable: true,
        get() {
          return performance.now() < recoveringUntil ? HTMLMediaElement.HAVE_METADATA : ready.get.call(this);
        },
      },
    });
    try {
      const start = a.currentTime;
      const deadline = performance.now() + 8000;
      while (!pauses && performance.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        if (steps.length && performance.now() >= recoveringUntil + 500) break;
      }
      return { slip, steps, writes, pauses, advanced: a.currentTime - start, lag: a.currentTime + offset - b.currentTime };
    } finally {
      delete b.currentTime;
      delete b.readyState;
      a.removeEventListener('pause', pause);
      b.removeEventListener('pause', pause);
    }
  }, { offset, slip });
  console.log('Buffered secondary step:', JSON.stringify(result));
  assert.ok(result.steps.length > 0 && result.steps.every((step) => step > 0 && step <= 0.30));
  assert.equal(result.pauses, 0);
  assert.ok(result.advanced >= 0.45 && Math.abs(result.lag) <= 0.15);
}
