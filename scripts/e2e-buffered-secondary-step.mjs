import assert from 'node:assert/strict';

// Recreate the observed clock discrepancies on the playing, muted local angle.
// Only its reported clock and its 42 ms post-seek readiness dip are synthetic.
export async function verifyBufferedSecondaryStep(page, offset, slip, decodeCost = 0) {
  await page.waitForFunction((offset) => {
    const a = document.querySelector('#video_0 video');
    const b = document.querySelector('#video_1 video');
    return a && b && !a.paused && !b.paused && !a.seeking && !b.seeking &&
      a.readyState >= 3 && b.readyState >= 3 && b.muted && b.playbackRate === 1 &&
      b.currentSrc.startsWith('file:') && Math.abs(a.currentTime + offset - b.currentTime) < 0.12;
  }, offset, { timeout: 8000 });
  const result = await page.evaluate(async ({ offset, slip, decodeCost }) => {
    const a = document.querySelector('#video_0 video');
    const b = document.querySelector('#video_1 video');
    const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
    const ready = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'readyState');
    let clockOffset = b.currentTime - (a.currentTime + offset - slip);
    // Add a measured-clock deficit after each seek to model decode time in
    // the longer-latency control. The underlying video and all seeks are real.
    let lastWrite = -Infinity;
    const lostTime = () => lastWrite === -Infinity ? 0 :
      Math.min(decodeCost, (performance.now() - lastWrite) / 1000);
    const rates = [];
    const samples = [];
    const initial = { wall: performance.now(), primary: time.get.call(a), secondary: time.get.call(b) };
    function observe(reason) {
      if (samples.length >= 140) return;
      const frames = (v) => {
        const stat = v.getVideoPlaybackQuality();
        return stat.totalVideoFrames - stat.droppedVideoFrames;
      };
      samples.push({
        reason, ms: Math.round(performance.now() - initial.wall),
        primary: time.get.call(a) - initial.primary,
        secondary: time.get.call(b) - initial.secondary,
        lag: a.currentTime + offset - b.currentTime,
        primaryFrames: frames(a), secondaryFrames: frames(b),
        primaryReady: a.readyState, secondaryReady: ready.get.call(b),
        primaryRate: a.playbackRate, secondaryRate: b.playbackRate,
        paused: a.paused || b.paused, seeking: b.seeking, muted: b.muted,
      });
    }
    const rateChanged = () => rates.push({
      rate: b.playbackRate,
      lag: a.currentTime + offset - b.currentTime,
      elapsed: performance.now() - lastWrite,
    });
    const rateObserved = () => observe('rate');
    const sampling = setInterval(() => observe('sample'), 40);
    b.addEventListener('ratechange', rateObserved);
    b.addEventListener('ratechange', rateChanged);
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
        get() { return time.get.call(this) - clockOffset - lostTime(); },
        set(value) {
          observe('seek');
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
          clockOffset += lostTime();
          lastWrite = performance.now();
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
      observe('start');
      const start = a.currentTime;
      const deadline = performance.now() + 8000;
      while (!pauses && performance.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        if (steps.length && performance.now() >= recoveringUntil + 500) break;
      }
      // Keep the original acceptance sample at the same instant. Check that
      // ordinary speed resumes and both clocks continue together afterwards.
      const settled = performance.now() >= recoveringUntil + 500;
      const advanced = a.currentTime - start;
      const lag = a.currentTime + offset - b.currentTime;
      const count = steps.length;
      const end = performance.now() + 650;
      let steadyLag = Math.abs(lag);
      while (settled && !pauses && performance.now() < end) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        steadyLag = Math.max(steadyLag, Math.abs(a.currentTime + offset - b.currentTime));
      }
      const visibility = document.visibilityState, focused = document.hasFocus();
      return { slip, decodeCost, steps, writes, rates, samples, visibility, focused, finalRate: b.playbackRate,
        settled, pauses, advanced, lag, steadyLag, extraSteps: steps.length - count };

    } finally {
      clearInterval(sampling);
      b.removeEventListener('ratechange', rateObserved);
      b.removeEventListener('ratechange', rateChanged);
      delete b.currentTime;
      delete b.readyState;
      a.removeEventListener('pause', pause);
      b.removeEventListener('pause', pause);
    }
  }, { offset, slip, decodeCost });
  console.log('Buffered secondary step:', JSON.stringify(result));
  assert.ok(result.steps.length > 0 && result.steps.every((step) => step > 0 && step <= 0.30));
  assert.equal(result.pauses, 0);
  assert.equal(result.settled, true, 'the deadline must not accept a fresh seek');
  if (decodeCost > 0) {
    assert.ok(result.rates.some(({ rate }) => rate > 1 && rate <= 1.5));
    assert.equal(result.extraSteps, 0);
    assert.ok(result.steadyLag <= 0.15);
  }
  assert.equal(result.finalRate, 1);
  assert.ok(result.advanced >= 0.45 && Math.abs(result.lag) <= 0.15);
}
