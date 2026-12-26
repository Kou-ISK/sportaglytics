import { focusBoundCapturePanel } from "./e2e-capture-focus.mjs";
import { verifyTimelineComposition } from './e2e-timeline-composition.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';

export async function timedButtonPoint(locator, title) {
  const point = await locator.evaluateAll((matches, expected) => {
    const [node] = matches;
    if (matches.length !== 1 || !document.hasFocus() ||
        (expected && node.querySelector('[data-code-window-title]')?.textContent !== expected)) return null;
    node.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: 'instant'});
    const rect = node.getBoundingClientRect();
    const x = Math.floor(rect.left + rect.width / 2);
    const y = Math.floor(rect.top + rect.height / 2);
    if (node.closest(':disabled, [aria-disabled="true"]') ||
        !node.contains(document.elementFromPoint(x, y))) return null;
    return {x, y};
  }, title);
  assert.ok(point, 'timed button must be unique, focused, enabled and unobscured');
  return point;
}

export async function clickTimedButton(page, locator, title) {
  const point = await timedButtonPoint(locator, title);
  await page.mouse.click(point.x, point.y);
}

// A renderer can be selected in Playwright while another detached window
// still receives keyboard input from the OS.
export async function focusShortcutWindow(desktop, page, until) {
  if (await focusBoundCapturePanel(desktop, page, until)) return;
  const owner = await desktop.browserWindow(page);
  try {
    await owner.evaluate(window => window.focus());
    await until(() => owner.evaluate(window => window.isFocused()), 'shortcut window has native focus');
    await page.waitForFunction(() => document.hasFocus());
  } finally {
    await owner.dispose();
  }
}

export async function verifyOtherPackageFocus({
  desktop,
  root,
  main,
  timeline,
  page,
  action,
  label,
  until,
  readTimeline,
}) {
  const other = join(root, 'Other isolated match.stpkg');
  await fs.cp(join(root, 'Synthetic.stpkg'), other, { recursive: true });
  const timelineFile = join(other, 'timeline.json');
  const otherScene = {
    id: 'other-match-instance',
    actionName: 'Other match row',
    startTime: 1,
    endTime: 2,
    labels: [],
    memo: '',
  };
  const baseline = {
    version: 2,
    rows: [{ id: 'other-row', name: otherScene.actionName, color: '#123456' }],
    instances: [otherScene],
  };
  await fs.writeFile(timelineFile, JSON.stringify(baseline));
  const previous = new Set(desktop.windows());
  await desktop.evaluate(
    ({ app }, path) => app.emit('open-file', { preventDefault() {} }, path),
    other,
  );
  const findWindow = (timeline) =>
    desktop
      .windows()
      .find(
        (p) =>
          !previous.has(p) &&
          (timeline
            ? p.url().endsWith('#/timeline')
            : p.url().includes('index.html') &&
              !p.url().includes('#/timeline')),
      );
  await until(
    () => Boolean(findWindow(false) && findWindow(true)),
    'a second match opened in its own player and timeline',
  );
  const otherMain = findWindow(false),
    otherTimeline = findWindow(true);
  await otherMain.waitForFunction(
    () => document.querySelector('#video_0_html5_api')?.duration > 0,
  );
  await otherTimeline
    .getByTestId('timeline-instance-' + otherScene.id)
    .waitFor();
  const expectedOther = JSON.parse(
    await fs.readFile(timelineFile, 'utf8'),
  ).instances;
  const original = await readTimeline();
  await focusShortcutWindow(desktop, otherTimeline, until);
  for (const key of [action, label, action, 'Space'])
    await otherTimeline.keyboard.press(key);
  await otherMain.waitForFunction(
    () => !document.querySelector('#video_0_html5_api').paused,
  );
  assert.equal(
    await main.locator('#video_0_html5_api').evaluate((v) => v.paused),
    true,
  );
  await otherTimeline.keyboard.press('Space');
  await otherMain.waitForFunction(
    () => document.querySelector('#video_0_html5_api').paused,
  );
  assert.deepEqual((await readTimeline()).instances, original.instances);
  assert.deepEqual(
    JSON.parse(await fs.readFile(timelineFile, 'utf8')).instances,
    expectedOther,
  );
  if (process.argv.includes('--state-text')) {
    await focusShortcutWindow(desktop, timeline, until);
    await verifyTimelineComposition({
      desktop, main, otherMain, timeline, original, readTimeline, until,
    });
    assert.deepEqual(
      JSON.parse(await fs.readFile(timelineFile, 'utf8')).instances,
      expectedOther,
    );
  }
  // Closing the player starts closing its auxiliary windows. Win32 may still
  // activate the departing timeline until its native window has been destroyed.
  const otherPlayer = await desktop.browserWindow(otherMain);
  try {
    await Promise.all([
      otherTimeline.waitForEvent('close'),
      otherMain.waitForEvent('close'),
      otherPlayer.evaluate(window => window.close()),
    ]);
  } finally {
    await otherPlayer.dispose();
  }
  await focusShortcutWindow(desktop, page, until);
}
