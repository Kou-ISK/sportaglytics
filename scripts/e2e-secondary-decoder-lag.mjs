import assert from 'node:assert/strict';

// Replay the measured discrepancy on a real, already playing local
// pair. Only the secondary's test clock offset and post-seek ready delay are
// synthetic. Actual play, pause, rate changes and decode remain observable.
export async function verifyBufferedSecondaryLag(page, offset, lag) {
  await page.waitForFunction(
    (sourceOffset) => {
      const primary = document.querySelector('#video_0 video');
      const secondary = document.querySelector('#video_1 video');
      return (
        primary &&
        secondary &&
        !primary.paused &&
        !secondary.paused &&
        !primary.seeking &&
        !secondary.seeking &&
        primary.readyState >= 3 &&
        secondary.readyState >= 3 &&
        secondary.playbackRate === 1 &&
        Math.abs(primary.currentTime + sourceOffset - secondary.currentTime) <
          0.12
      );
    },
    offset,
    { timeout: 8000 },
  );
  const outcome = await page.evaluate(
    async ({ sourceOffset, lag }) => {
      const primary = document.querySelector('#video_0 video');
      const secondary = document.querySelector('#video_1 video');
      const proto = HTMLMediaElement.prototype;
      const time = Object.getOwnPropertyDescriptor(proto, 'currentTime');
      const ready = Object.getOwnPropertyDescriptor(proto, 'readyState');
      if (
        !time?.get ||
        !time.set ||
        !ready?.get ||
        !secondary.muted ||
        primary.paused ||
        secondary.paused ||
        !secondary.currentSrc.startsWith('file:')
      )
        throw new Error('Expected a running main and muted local secondary');
      const clockOffset =
        secondary.currentTime - (primary.currentTime + sourceOffset - lag);
      const observed = {
        writes: 0,
        pauses: 0,
        accelerated: false,
        peakRate: secondary.playbackRate,
        restored: false,
        lag: null,
      };
      let recoveringUntil = -Infinity;
      const pause = () => {
        observed.pauses++;
      };
      const rate = () => {
        observed.peakRate = Math.max(observed.peakRate, secondary.playbackRate);
        if (secondary.playbackRate > 1) observed.accelerated = true;
        if (observed.accelerated && secondary.playbackRate === 1)
          observed.restored = true;
      };
      primary.addEventListener('pause', pause);
      secondary.addEventListener('pause', pause);
      secondary.addEventListener('ratechange', rate);
      Object.defineProperties(secondary, {
        currentTime: {
          configurable: true,
          get() {
            return time.get.call(this) - clockOffset;
          },
          set(value) {
            observed.writes++;
            recoveringUntil = performance.now() + 140;
            time.set.call(this, value + clockOffset);
          },
        },
        readyState: {
          configurable: true,
          get() {
            return performance.now() < recoveringUntil
              ? HTMLMediaElement.HAVE_METADATA
              : ready.get.call(this);
          },
        },
      });
      try {
        const deadline = performance.now() + 8500;
        do {
          await new Promise((resolve) => setTimeout(resolve, 20));
          observed.lag =
            primary.currentTime + sourceOffset - secondary.currentTime;
          if (observed.restored || observed.pauses) break;
        } while (performance.now() < deadline);
        return observed;
      } finally {
        delete secondary.currentTime;
        delete secondary.readyState;
        primary.removeEventListener('pause', pause);
        secondary.removeEventListener('pause', pause);
        secondary.removeEventListener('ratechange', rate);
      }
    },
    { sourceOffset: offset, lag },
  );
  console.log(
    'Measured buffered secondary correction:',
    JSON.stringify(outcome),
  );
  assert.equal(
    outcome.writes,
    0,
    'bounded secondary lag should recover without flushing the decoder',
  );
  assert.equal(outcome.pauses, 0, 'both transports must keep playing');
  assert.ok(outcome.peakRate <= 2, 'secondary correction must stay bounded');
  assert.ok(
    outcome.accelerated && outcome.restored,
    'secondary must recover and restore the normal rate',
  );
  assert.ok(
    Math.abs(outcome.lag) < 0.12,
    'secondary must rejoin the primary clock',
  );
}
