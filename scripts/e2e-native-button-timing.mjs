import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { workingDocument } from './e2e-native-working-path.mjs';

// Wait for the recording owner to respond after each input. A subsequent
// key must not hide a click that started a two-press recording.
async function activeNames(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const panel = window.electronAPI.codingPanelWindow;
    const receive = (state) => {
      panel.offSync(receive);
      clearTimeout(timeout);
      resolve(Object.keys(state.activeRecordings));
    };
    const timeout = setTimeout(() => {
      panel.offSync(receive);
      reject(new Error('No recording state after button input'));
    }, 5000);
    panel.onSync(receive);
    panel.sendCommand({ type: 'request-sync' });
  }));
}

// Remove only the two known flag names from a synthetic keyed archive.
// Keep the stored seconds, object offsets and Cocoa shortcut unchanged.
async function verifyUncertainTimes({ desktop, root, bytes, openFile, until, readTimeline }) {
  const before = (await readTimeline()).instances;
  const source = join(root, 'Incomplete timing.CWcode2SC');
  const incomplete = Buffer.from(bytes);
  for (const key of ['m_hasCustomLeadTime', 'm_hasLagTime']) {
    const offset = incomplete.indexOf(key);
    assert.ok(offset > 0 && offset === incomplete.lastIndexOf(key));
    incomplete.write('x', offset);
  }
  await fs.writeFile(source, incomplete);
  const copy = await workingDocument(desktop, source);
  for (const path of [source, copy]) {
    const page = await openFile(path, copy);
    const { layout } = JSON.parse(await fs.readFile(copy, 'utf8'));
    const code = layout.buttons.find((b) => b.nativeOrigin?.shortcut?.keys === 'c');
    assert.deepEqual(code.nativeOrigin.sourceTiming, {
      customLeadSeconds: 1.25,
      lagSeconds: 1.5,
      lagReactive: false,
    });
    const button = page.locator('[data-code-window-button="' + code.id + '"]');
    await button.waitFor();
    const reason = /自動終了の有効・無効が不明/;
    assert.match(await button.getAttribute('title'), reason);
    const issues = page.locator('details').filter({ hasText: '使用できないキー割当' });
    assert.match(await issues.textContent(), reason);
    await focusShortcutWindow(desktop, page, until);
    for (const press of [() => button.click(), () => page.keyboard.press('c')]) {
      await press();
      assert.deepEqual(await activeNames(page), []);
      assert.notEqual(await button.getAttribute('data-code-window-recording'), 'true');
      assert.deepEqual((await readTimeline()).instances, before);
    }
  }
  assert.deepEqual(await fs.readFile(source), incomplete);
  console.log('PASS incomplete archive timing: inactive click and key, working copy, original intact');
}

export async function verifyNativeButtonTiming({
  desktop,
  root,
  openFile,
  timeline,
  main,
  readTimeline,
  until,
}) {
  const source = join(root, 'Timed button.CWcode2SC');
  const fixture = new URL(
    '../electron/src/sportscodeWindow/timed-recording.synthetic.b64',
    import.meta.url,
  );
  const bytes = Buffer.from(await fs.readFile(fixture, 'utf8'), 'base64');
  await fs.writeFile(source, bytes);
  const before = (await readTimeline()).instances;
  if (process.argv.includes('--state-text')) {
    await verifyUncertainTimes({ desktop, root, bytes, openFile, until, readTimeline });
  }
  const page = await openFile(source, join(root, 'Timed button.stcw'));
  assert.deepEqual((await readTimeline()).instances, before);
  const video = main.locator('#video_0_html5_api');
  const time = () => video.evaluate((v) => v.currentTime);
  assert.equal(await video.evaluate((v) => v.paused), true);
  // Seek via the timeline transport. A fixed frame makes the persisted interval unambiguous.
  await timeline.evaluate(() =>
    window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time: 4 }),
  );
  await until(
    async () => Math.abs((await time()) - 4) < 0.03,
    'displayed the activation frame',
  );
  await page.bringToFront();
  await page.keyboard.press('c');
  await timeline.bringToFront();
  await timeline.keyboard.press('Space');
  await until(
    async () => (await time()) > 4.35,
    'advanced during the lag interval',
  );
  await page.bringToFront();
  await page.keyboard.press('c');
  await page.keyboard.press('Shift+C');
  await until(
    async () => (await readTimeline()).instances.length === before.length + 1,
    'one automatic completion',
  );
  await timeline.bringToFront();
  await timeline.keyboard.press('Space');
  await until(
    async () => video.evaluate((v) => v.paused),
    'stopped the movie after automatic completion',
  );
  const after = (await readTimeline()).instances;
  const clip = after.find((c) => !before.some((old) => old.id === c.id));
  assert.equal(clip.actionName, 'Away input Lineout');
  assert.ok(Math.abs(clip.startTime - 2.75) < 0.04, String(clip.startTime));
  assert.ok(Math.abs(clip.endTime - 5.5) < 0.04, String(clip.endTime));
  assert.deepEqual(clip.labels, [
    { group: 'Set Piece', name: 'Away input Throw' },
  ]);
  assert.deepEqual(
    after.filter((c) => c.id !== clip.id),
    before,
  );
  assert.deepEqual(await fs.readFile(source), bytes);
  console.log(
    'Native timing: imported key, fractional lead, automatic end without extension, grouped label and unchanged original passed',
  );
}
