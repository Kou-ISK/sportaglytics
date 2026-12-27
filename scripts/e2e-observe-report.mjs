import { expect } from 'playwright/test';

// A review advances automatically, even while the other window is still
// acknowledging the click. Observe the first scene before dispatching it.
export async function review(main, trigger, count, interval, instanceId) {
  const finish = main.getByRole('button', { name: 'レビューを終了', exact: true });
  await expect(finish).toHaveCount(0);
  // The first lineout lasts 500 ms. Sample visible frames in the renderer,
  // independently of locator polling and the other window's click response.
  await main.evaluate(({ expected, interval, instanceId }) => {
    const state = { seen: false, frame: 0 };
    globalThis.reportObservation = state;
    const sample = () => {
      const visible = Array.from(document.querySelectorAll('[role="status"]'))
        .some((node) => node.textContent.trim() === expected &&
          (instanceId === undefined || node.getAttribute('data-review-instance-id') === instanceId) &&
          node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
          node.getBoundingClientRect().height > 0);
      if (visible && (!interval || Array.from(document.querySelectorAll('video')).some(
        (v) => !v.paused && v.currentTime >= interval[0] && v.currentTime < interval[1],
      ))) {
        state.seen = true;
        return;
      }
      state.frame = requestAnimationFrame(sample);
    };
    state.frame = requestAnimationFrame(sample);
  }, { expected: '映像レビュー 1 / ' + count, interval, instanceId });
  try {
    await Promise.all([
      main.waitForFunction(() => globalThis.reportObservation.seen),
      trigger.click(),
    ]);
    await finish.click();
    await expect(finish).toHaveCount(0);
  } finally {
    await main.evaluate(() => {
      cancelAnimationFrame(globalThis.reportObservation.frame);
      delete globalThis.reportObservation;
    });
  }
}
