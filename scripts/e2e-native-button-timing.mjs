import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';

export async function verifyNativeButtonTiming({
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
  const page = await openFile(source, join(root, 'Timed button.stcw'));
  const before = (await readTimeline()).instances;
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
