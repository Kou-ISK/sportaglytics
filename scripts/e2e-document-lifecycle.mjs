import { writeSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

// Use the real first-run flow. firstWindow() can still be navigating to the
// signed renderer, so writing storage and reloading it here races app startup.
export async function finishFirstRun(main) {
  const skip = main.getByRole('button', { name: 'スキップ', exact: true });
  await skip.click();
  await skip.waitFor({ state: 'hidden' });
  await main.waitForFunction(
    () => localStorage.getItem('sportaglytics-onboarding-completed') === 'true',
  );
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
    writeSync(3, step + '\n');
  }
}

// Never publish window titles, paths, URLs, dialog contents or exception text.
export function lastDocumentStep(output) {
  return String(output ?? '')
    .split(/\r?\n/)
    .reverse()
    .find((line) =>
      /^(first-run|launcher-ready|timeline-ready|close-(recent|drop|dialog)|remaining-(loading|timeline|main|other)|no-windows|playlist-open)$/.test(line),
    );
}
