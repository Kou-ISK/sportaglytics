import { once } from 'node:events';
import { finishDesktop } from './macos/signed-process-boundary.mjs';

// This test discards its synthetic Playlist. On Windows/Linux destroying
// the last window already quits the app. Do not race it with a second quit.
// Don't reuse the profile or rewrite timeline.json until the child exits.
export async function closeReview(application, observe) {
  await finishDesktop(
    application,
    async () => {
      const closed = once(application, 'close');
      await application
        .evaluate(({ BrowserWindow }) => {
          for (const window of BrowserWindow.getAllWindows()) window.destroy();
        })
        .catch(() => {
          // Transport can close before the acknowledgement at window-all-closed.
          // Require both transport closure and clean OS exit in either case.
          if (process.platform === 'darwin')
            throw Error('Review window teardown failed');
        });
      if (process.platform === 'darwin') await application.close();
      await closed;
    },
    (line) => {
      console.log(line.replace('signed-exit', 'review-exit'));
      observe?.(line);
    },
  );
}

// Observation never grants readiness. The original visible-region assertion
// is the only success condition and starts immediately, with its own deadline.
export async function waitReviewTimeline(application, page, phase) {
  const started = performance.now();
  const mark = (label) =>
    console.log(
      'Review',
      phase,
      label,
      Math.round(performance.now() - started),
    );
  let active = true;
  const events = [
    'crash',
    'close',
    'pageerror',
    'domcontentloaded',
    'load',
  ].map((name) => [name, () => mark(name)]);
  for (const [event, handle] of events) page.on(event, handle);
  const timer = setTimeout(() => {
    mark('probe');
    // No playback commands, focus changes, IPC sync requests or file data.
    void page
      .evaluate(() => ({
        loading: document.readyState === 'loading',
        hidden: document.hidden,
        preload: !!window.electronAPI?.timelineWindow,
        mounted: !!document.getElementById('root')?.childElementCount,
        syncing:
          document.body?.textContent?.includes('タイムラインを同期中…') ===
          true,
        region: !!document.querySelector(
          '[role="region"][aria-label="タイムライン"]',
        ),
      }))
      .then(
        (state) => {
          if (active) mark(JSON.stringify(state));
        },
        () => {
          if (active) mark('renderer-unavailable');
        },
      );
    void application
      .evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .filter(
            (win) =>
              !win.isDestroyed() &&
              win.webContents.getURL().endsWith('#/timeline'),
          )
          .map((win) => ({
            visible: win.isVisible(),
            loading: win.webContents.isLoadingMainFrame(),
            crashed: win.webContents.isCrashed(),
          })),
      )
      .then(
        (state) => {
          if (active) mark('main ' + JSON.stringify(state));
        },
        () => {
          if (active) mark('main-unavailable');
        },
      );
  }, 5000);
  try {
    await page
      .getByRole('region', { name: 'タイムライン', exact: true })
      .waitFor();
    mark('visible');
  } finally {
    active = false;
    clearTimeout(timer);
    for (const [event, handle] of events) page.off(event, handle);
  }
}
