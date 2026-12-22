import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { workingDocument } from './e2e-native-working-path.mjs';

// Observe the owner's next reply without replacing the floating window's
// single onSync subscriber. A second press must not hide a spurious start.
async function activeNames(desktop, main, page) {
  const owner = await desktop.browserWindow(main);
  const reply = await owner.evaluateHandle(({ webContents }) => ({
    names: new Promise(resolve => {
      const channel = 'coding-panel:sync-to-window';
      const receive = (_, state) => {
        clearTimeout(timeout);
        resolve(Object.keys(state.activeRecordings));
      };
      const timeout = setTimeout(() => {
        webContents.ipc.off(channel, receive);
        resolve(null);
      }, 5000);
      webContents.ipc.once(channel, receive);
    }),
  }));
  try {
    await page.evaluate(() => window.electronAPI.codingPanelWindow.sendCommand({ type: 'request-sync' }));
    const names = await reply.evaluate(response => response.names);
    assert.ok(names, 'No recording state after button input');
    return names;
  } finally {
    await reply.dispose();
    await owner.dispose();
  }
}

// Remove only the two known flag names from a synthetic keyed archive.
// Keep the stored seconds, object offsets and Cocoa shortcut unchanged.
async function verifyUncertainTimes({ desktop, main, root, bytes, openFile, until, readTimeline }) {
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
      assert.deepEqual(await activeNames(desktop, main, page), []);
      assert.notEqual(await button.getAttribute('data-code-window-recording'), 'true');
      assert.deepEqual((await readTimeline()).instances, before);
    }
  }
  assert.deepEqual(await fs.readFile(source), incomplete);
  console.log('PASS incomplete archive timing: inactive click and key, working copy, original intact');
}

async function verifyWindowLead({ desktop, root, openFile, until, readTimeline, timeline, main }) {
  const source = join(root, 'Window lead.CWcode2SC');
  const bytes = Buffer.from(await fs.readFile(new URL(
    '../electron/src/sportscodeWindow/unread-lead.synthetic.b64', import.meta.url,
  ), 'utf8'), 'base64');
  await fs.writeFile(source, bytes);
  const copy = await workingDocument(desktop, source);
  const page = await openFile(source, copy);
  const before = (await readTimeline()).instances;
  const { layout } = JSON.parse(await fs.readFile(copy, 'utf8'));
  const button = key => {
    const code = layout.buttons.find(b => b.nativeOrigin.shortcut.keys === key);
    return page.locator('[data-code-window-button="' + code.id + '"]');
  };
  await button('u').waitFor();
  assert.match(await button('u').getAttribute('title'), /ウィンドウの開始前時間を読み取れません/);
  await focusShortcutWindow(desktop, page, until);
  for (const press of [() => button('u').click(), () => page.keyboard.press('u')]) {
    await press();
    assert.deepEqual(await activeNames(desktop, main, page), []);
    assert.deepEqual((await readTimeline()).instances, before);
  }
  const seek = async time => {
    await timeline.evaluate(t =>
      window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time: t }), time);
    await until(() => main.locator('#video_0_html5_api').evaluate((v, t) =>
      v.paused && !v.seeking && Math.abs(v.currentTime - t) < .03, time), 'manual lead seek');
  };
  await seek(1);
  await button('k').click();
  await until(async () => (await button('k').getAttribute('data-code-window-recording')) === 'true',
    'explicit zero lead active in the recording window');
  assert.deepEqual(await activeNames(desktop, main, page), ['Instant']);
  await seek(3);
  await focusShortcutWindow(desktop, page, until);
  await page.keyboard.press('k');
  await until(async () => (await readTimeline()).instances.length === before.length + 1, 'explicit zero lead');
  const rows = (await readTimeline()).instances;
  const clip = rows.find(row => !before.some(old => old.id === row.id));
  assert.equal(clip.actionName, 'Instant');
  assert.ok(Math.abs(clip.startTime - 1) < .04 && Math.abs(clip.endTime - 3) < .04);
  assert.deepEqual(rows.filter(row => row.id !== clip.id), before);
  assert.deepEqual(await fs.readFile(source), bytes);
  console.log('PASS unparsed window lead blocks inheritance, explicit zero records 1..3');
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
  if (process.argv.includes('--state-text')) {
    await verifyWindowLead({ desktop, root, openFile, until, readTimeline, timeline, main });
    await verifyUncertainTimes({ desktop, main, root, bytes, openFile, until, readTimeline });
  }
  const before = (await readTimeline()).instances;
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
