import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

// Observe the detached window and the saved timeline, including a period
// when neither source remains active but the timed Code still owns its row.
export async function verifyGuardedFlow({ controls, desktop, readTimeline, until, capture, seek, at }) {
  const { page, button } = controls;
  const before = (await readTimeline()).instances;
  const title = (key, value) => expect(button(key).locator('[data-code-window-title]')).toHaveText(value);
  const state = (key, on) => until(() => button(key).evaluate((node, active) =>
    (node.dataset.codeWindowRecording === 'true') === active, on), 'guarded flow ' + key + ' ' + on);
  const output = value => expect(button('x').locator('output')).toHaveText(value);
  const now = async () => (await capture()).elapsedSeconds;
  const press = async (offset, letter, keyboard) => {
    if (!capture) await seek(at - 3 + offset);
    if (keyboard) await focusShortcutWindow(desktop, page, until);
    const lower = capture ? (await now()) - .5 : at - 3 + offset - .04;
    if (keyboard) await page.keyboard.press(letter);
    else await button(letter).click();
    return [lower, capture ? (await now()) + .15 : at - 3 + offset + .04];
  };
  const keys = !!capture || at > 4;
  const near = !capture && at !== 10;
  const first = near ? 'u' : 'w';
  const other = near ? 'w' : 'u';
  const track = near ? 'Track Near' : 'Track Far';
  const peer = near ? 'Track Far' : 'Track Near';
  const name = near ? 'Review Near' : 'Review Far';
  const color = near ? 'rgb(0, 204, 102)' : 'rgb(102, 51, 0)';
  await title('u', 'Track Near');
  await title('w', 'Track Far');
  await output('0');
  const begin = await press(0, first, keys);
  await state(first, true);
  await title('o', name);
  const both = await press(.25, other, !keys);
  await state(other, true);
  await title('o', '');
  await press(.5, 'o', true);
  await state('o', false);
  await output('0');
  if (capture) await until(async () => (await now()) >= both[1] + .25, 'second track open');
  const off = await press(.75, other, keys);
  await state(other, false);
  await title('o', name);
  const opened = await press(1, 'o', keys);
  await state('o', true);
  await output('1');
  const stop = await press(1.25, first, !keys);
  await state(first, false);
  await title('l', 'Verified');
  await press(1.5, 'l', !keys);
  const switchAt = await press(1.75, other, keys);
  await state(other, true);
  await title('o', name);
  await expect(button('o')).toHaveCSS('background-color', color);
  if (capture) await until(async () => (await now()) >= switchAt[1] + .25, 'new track open');
  const end = await press(2.25, other, !keys);
  await state(other, false);
  if (!capture) await seek(at + 1.25);
  await state('o', false);
  await output('0');
  await title('l', '');
  await title('o', '');
  await until(async () => (await readTimeline()).instances.length === before.length + 4,
    'four guarded flow rows persisted');
  const saved = (await readTimeline()).instances;
  const fresh = saved.filter(c => !before.some(b => b.id === c.id));
  assert.deepEqual(saved.filter(c => !fresh.includes(c)), before);
  assert.equal(new Set(fresh.map(c => c.id)).size, 4);
  const ordered = fresh.slice().sort((a,b) => a.startTime - b.startTime);
  const peers = ordered.filter(c => c.actionName === peer);
  assert.equal(peers.length, 2);
  for (const [row, from, to, timed] of [
    [fresh.find(c => c.actionName === track), begin, stop, false],
    [peers[0], both, off, false],
    [peers[1], switchAt, end, false],
    [fresh.find(c => c.actionName === name), opened, opened, true],
  ]) {
    assert.ok(row && row.startTime < row.endTime);
    const start = row.startTime + (timed ? .25 : 0);
    const finish = row.endTime - (timed ? 3 : 0);
    assert.ok(start >= from[0] && start <= from[1] && finish >= to[0] && finish <= to[1],
      JSON.stringify({ row, from, to }));
    if (timed) assert.ok(Math.abs(start - finish) < .001);
    assert.deepEqual(row.labels ?? [], timed ? [{ group: 'Review', name: 'Verified' }] : []);
  }
  await controls.unchanged();
  console.log('PASS guarded flow: renamed sources, pin, state, label and timers', capture ? 'Capture' : at);
  return fresh;
}
