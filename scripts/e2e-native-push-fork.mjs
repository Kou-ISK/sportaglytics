import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

// Each effect is a complete script on its receiver. Exercise the public
// document and window entry points without injecting routes or clock ticks.
export async function verifyPushFork({
  controls, desktop, readTimeline, until, capture, seek, timeline, at, isPaused,
}) {
  const { page, button } = controls;
  const before = (await readTimeline()).instances;
  assert.deepEqual(controls.layout.nativeDraft.links, []);
  const state = (id, on) => until(() => button(id).evaluate((node, active) =>
    (node.dataset.codeWindowRecording === 'true') === active, on), 'branch ' + id + ' ' + on);
  const press = async (id, keyboard) => {
    if (keyboard) {
      await focusShortcutWindow(desktop, page, until);
      await page.keyboard.press(id);
    } else await button(id).click();
  };
  const playPause = async () => {
    await focusShortcutWindow(desktop, timeline, until);
    await timeline.keyboard.press('Space');
  };
  const title = button('v').locator('[data-code-window-title]');
  const keys = !!capture || at > 4;
  if (!capture) await seek(at - 3);
  await expect(title).toHaveText('');
  const low = capture ? (await capture()).elapsedSeconds - .5 : at - 3 - .04;
  for (const [key, keyboard] of [['o', keys], ['x', !keys], ['u', keys], ['g', !keys]]) {
    await press(key, keyboard);
    await state(key, true);
  }
  const high = capture ? (await capture()).elapsedSeconds + .1 : at - 3 + .04;
  await state('i', true);
  if (!capture) {
    assert.ok(await isPaused());
    await state('k', false);
    await state('d', false);
    await playPause();
    await until(async () => !(await isPaused()), 'advance both branches');
  }
  for (const key of ['k', 'd', 'l']) await state(key, true);
  await state('x', false);
  await state('o', false);
  if (!capture) {
    await playPause();
    await until(isPaused, 'pause before applying shared label');
  }
  await expect(title).toHaveText('Checked');
  await press('v', !keys);
  await page.getByRole('button', { name: '記録中のコードをすべて確定' }).click();
  await expect(title).toHaveText('');
  await until(async () => (await readTimeline()).instances.length === before.length + 8,
    'eight branch intervals persisted');
  const saved = (await readTimeline()).instances;
  const rows = saved.filter(c => !before.some(old => old.id === c.id));
  assert.deepEqual(saved.filter(c => !rows.includes(c)), before);
  assert.equal(new Set(rows.map(c => c.id)).size, 8);
  const get = name => rows.find(c => c.actionName === name);
  for (const row of rows) {
    assert.ok(row.endTime > row.startTime);
    assert.deepEqual(row.labels ?? [], ['Early','Late'].includes(row.actionName)
      ? [] : [{ group: 'Review', name: 'Checked' }]);
  }
  for (const name of ['Open review', 'Close review', 'Early', 'Late']) {
    const { startTime } = get(name);
    assert.ok(startTime >= low && startTime <= high, JSON.stringify({name, startTime, low, high}));
  }
  const start = get('Open review').startTime;
  const close = get('Close review').startTime;
  for (const [name, offset] of [['Wide', 0], ['Phase', .75], ['Segment', .5], ['Detail', 2]]) {
    assert.ok(Math.abs(get(name).startTime - start - offset) < .001, name);
  }
  assert.ok(Math.abs(get('Early').endTime - close - 2) < .001);
  assert.ok(Math.abs(get('Late').endTime - close - 3) < .001);
  await controls.unchanged();
  console.log('PASS branching PUSH: separate starts, two exits, eight intervals, six labels, original bytes',
    capture ? 'Capture' : 'playhead ' + at);
  return rows;
}
