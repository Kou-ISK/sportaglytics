import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

// The same native Code is opened twice while a second Code stays open.
// The latter receives one label. Both new instances must each have their own.
export async function verifyActivationLabel({ controls, desktop, until, readTimeline, seek, at, capture }) {
  const { button, page } = controls;
  const before = (await readTimeline()).instances;
  const marker = button('U');
  const parent = button('i');
  await expect(marker).toHaveAttribute('title', /開始時に記録中のコードに追加：Zone \/ North/);
  const press = async (key) => {
    await focusShortcutWindow(desktop, page, until);
    await page.keyboard.press(key);
  };
  const waitFor = async (item, on) => until(() => item.evaluate((node, expected) =>
    (node.dataset.codeWindowRecording === 'true') === expected, on), 'tracked recording ' + on);
  await marker.click();
  await waitFor(marker, true);
  await page.getByRole('button', { name: '記録中のコードをすべて取り消す' }).click();
  await waitFor(marker, false);
  assert.deepEqual((await readTimeline()).instances, before);

  const now = async () => (await capture()).elapsedSeconds;
  const start = capture ? await now() : at - 3;
  let previous = start - 0.5;
  const act = async (step, item, key, on) => {
    const time = start + step * 0.5;
    if (capture) await until(async () => (await now()) >= Math.max(time, previous + 0.25), 'advancing tracked clock');
    else await seek(time);
    const lo = capture ? await now() - 0.5 : time - 0.04;
    if (key) await press(key);
    else await item.click();
    await waitFor(item, on);
    if (capture) previous = await now();
    return [lo, capture ? previous + 0.1 : time + 0.04];
  };
  const opened = await act(0, parent, null, true);
  const first = await act(1, marker, 'Shift+U', true);
  const firstEnd = await act(2, marker, null, false);
  const second = await act(3, marker, null, true);
  const secondEnd = await act(4, marker, 'Shift+U', false);
  const end = await act(5, parent, 'i', false);
  await until(async () => (await readTimeline()).instances.length === before.length + 3,
    'three completed intervals with tracked labels');
  const saved = (await readTimeline()).instances;
  const fresh = saved.filter(item => !before.some(old => old.id === item.id));
  assert.deepEqual(saved.filter(item => !fresh.includes(item)), before);
  assert.equal(new Set(fresh.map(item => item.id)).size, 3);
  const marks = fresh.filter(c => c.actionName === 'Marker').sort((a, b) => a.startTime - b.startTime);
  for (const [clip, lead, from, to] of [
    [marks[0], 0, first, firstEnd], [marks[1], 0, second, secondEnd],
    [fresh.find(c => c.actionName === 'Pitch'), 0.375, opened, end],
  ]) {
    assert.ok(clip && clip.startTime < clip.endTime &&
      clip.startTime + lead >= from[0] && clip.startTime + lead <= from[1] &&
      clip.endTime >= to[0] && clip.endTime <= to[1], JSON.stringify({ clip, from, to }));
    assert.deepEqual(clip.labels, [{ group: 'Zone', name: 'North' }]);
  }
  await controls.unchanged();
  console.log('PASS tracked ADD LABEL, cancel, key and click', capture ? 'Capture' : 'playhead ' + at);
  return fresh;
}
