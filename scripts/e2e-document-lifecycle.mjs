import { writeSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

// Use the real first-run flow. firstWindow() can still be navigating to the
// signed renderer, so writing storage and reloading it here races app startup.
export async function finishFirstRun(main, step = lifecycleStep) {
  // A BrowserWindow is announced before the app has committed its first
  // document. Require both the actual launcher and the preload API before
  // interacting with the tutorial. Never seed storage, reload, or retry.
  step('launcher-document');
  // Observe navigation passively. In particular, do not start a fresh
  // timeout at commit or skip the DOM check if the URL already matches.
  const launcher = url => url.protocol === 'file:' &&
    url.pathname.endsWith('/index.html') && !url.hash;
  const atLauncher = value => value.startsWith('file:') && launcher(new URL(value));
  const committed = frame => {
    if (frame === main.mainFrame() && atLauncher(frame.url()))
      step('launcher-commit');
  };
  main.on('framenavigated', committed);
  try {
    if (atLauncher(main.url())) step('launcher-existing');
    await main.waitForURL(launcher, { waitUntil: 'domcontentloaded' });
    step('launcher-dom');
  } finally {
    main.off('framenavigated', committed);
  }
  await main.bringToFront();
  step('launcher-mount');
  await main.waitForFunction(() =>
    Boolean(document.querySelector('main[aria-label="分析を開始"]') &&
      window.electronAPI?.playlist?.loadPlaylistFile),
  );
  step('tutorial-click');
  const skip = main.getByRole('button', { name: 'スキップ', exact: true });
  await skip.click();
  step('tutorial-close');
  await skip.waitFor({ state: 'hidden' });
  step('tutorial-persist');
  await main.waitForFunction(
    () => localStorage.getItem('sportaglytics-onboarding-completed') === 'true',
  );
  step('launcher-focus');
  await main.getByRole('main', { name: '分析を開始' }).waitFor();
}

// Video decode and the detached Timeline start independently. Require the
// actual fixture row to render in this session before exercising Close.
export async function waitForPackageTimeline(app) {
  const deadline = Date.now() + 20000;
  do {
    const timeline = app.windows().find(
      (page) => !page.isClosed() && page.url().endsWith('#/timeline'),
    );
    if (timeline) {
      await timeline
        .getByRole('button', { name: 'Attack 行', exact: true })
        .waitFor({ timeout: Math.max(1, deadline - Date.now()) });
      return;
    }
    await delay(50);
  } while (Date.now() < deadline);
  throw new Error('Package Timeline did not open');
}

export function lifecycleStep(step) {
  if (process.argv.includes('--report-document-phases')) {
    writeSync(3, step + '\n' + 'CLOCK ' + step + ' ms=' + Math.round(performance.now()) + '\n');
  }
}

// Never publish window titles, paths, URLs, dialog contents or exception text.
export function lastDocumentStep(output) {
  return String(output ?? '')
    .split(/\r?\n/)
    .reverse()
    .find((line) =>
      /^(first-run|launcher-(document|commit|existing|dom|mount|focus|ready)|tutorial-(click|close|persist)|timeline-ready|close-(recent|drop|dialog)|remaining-(loading|timeline|main|other)|no-windows|playlist-open)$/.test(line),
    );
}

// Monotonic milliseconds since this scenario's process started. Only forward
// bounded clock readings for fixed stages, including successful operations.
export function documentTimings(output) {
  return String(output ?? '')
    .split(/\r?\n/)
    .filter((line) =>
      /^CLOCK (first-run|launcher-(document|commit|existing|dom|mount|focus|ready)|tutorial-(click|close|persist)|paint-(launch|ready|tracked|dual|static|meeting|checked|closed)|samples-(tracked|dual|static|meeting)) ms=[0-9]{1,6}$/.test(line),
    )
    .slice(0, 16);
}
