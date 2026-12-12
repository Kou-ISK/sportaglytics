import { pressHostedMacKey } from './e2e-hosted-mac-key.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';

export async function verifyOtherPackageFocus({
  desktop,
  root,
  main,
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
  await otherTimeline.bringToFront();
  for (const key of [action, label, action, 'Space'])
    await pressHostedMacKey(desktop, otherTimeline, key);
  await otherMain.waitForFunction(
    () => !document.querySelector('#video_0_html5_api').paused,
  );
  assert.equal(
    await main.locator('#video_0_html5_api').evaluate((v) => v.paused),
    true,
  );
  await pressHostedMacKey(desktop, otherTimeline, 'Space');
  await otherMain.waitForFunction(
    () => document.querySelector('#video_0_html5_api').paused,
  );
  assert.deepEqual((await readTimeline()).instances, original.instances);
  assert.deepEqual(
    JSON.parse(await fs.readFile(timelineFile, 'utf8')).instances,
    expectedOther,
  );
  console.log('PASS hosted macOS second package: its Space changed only its movie, and both saved timelines retained all scenes and labels');
  await otherMain.close();
  await page.bringToFront();
}
