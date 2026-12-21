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
  // A second pass uses the same controls with a timed ADD LABEL writer.
  // Seek back only after all previous intervals have closed. The capture
  // version leaves the playhead frozen and uses the running capture clock.
  const armed = await press(.1, first, !keys);
  await state(first, true);
  await title('o', name);
  // Playhead mode seeks between inputs. Capture reads the last confirmed
  // sample (valid for at most 500 ms), so UI acknowledgements alone cannot
  // establish a positive interval. Advance before firing the timed commands
  // to preserve their overlap. Keep the original bounds on all four rows.
  if (capture) {
    await until(async () => (await now()) >= armed[1] + .5, 'advance Capture between manual start and stop');
    await state(first, true);
    await title('o', name);
  }
  const second = await press(.55, 'o', keys);
  await state('o', true);
  await output('1');
  const sampled = await press(.9, 'g', !keys);
  await state('g', true);
  const closed = await press(1.4, first, keys);
  await state(first, false);
  if (!capture) await seek(at + .75);
  await state('g', false);
  await state('o', false);
  await output('0');
  const idle = await press(3.85, 'g', keys);
  await state('g', true);
  if (!capture) await seek(at + 2.1);
  await state('g', false);
  await until(async () => (await readTimeline()).instances.length === saved.length + 4,
    'timed marker, two open rows and an independent idle marker');
  const after = (await readTimeline()).instances;
  const extra = after.filter(c => !saved.some(b => b.id === c.id));
  assert.deepEqual(after.filter(c => !extra.includes(c)), saved);
  assert.equal(new Set(extra.map(c => c.id)).size, 4);
  const markers = extra.filter(c => c.actionName === 'Sample').sort((a,b) => a.startTime - b.startTime);
  assert.equal(markers.length, 2);
  const tagged = [{ group: 'Route', name: near ? 'Near' : 'Far' }];
  if (capture) assert.ok(closed[0] > armed[1], JSON.stringify({ armed, closed }));
  for (const [row, from, to, lead, lag, labels] of [
    [extra.find(c => c.actionName === track), armed, closed, 0, 0, tagged],
    [extra.find(c => c.actionName === name), second, second, .25, 3, tagged],
    [markers[0], sampled, sampled, 0, 1, tagged],
    [markers[1], idle, idle, 0, 1, [{ group: '', name: 'Idle' }]],
  ]) {
    assert.ok(row && row.startTime < row.endTime, JSON.stringify({
      from, to, lead, lag, intervals: extra.map(c => [c.actionName, c.startTime, c.endTime]),
    }));
    const start = row.startTime + lead;
    const finish = row.endTime - lag;
    assert.ok(start >= from[0] && start <= from[1] && finish >= to[0] && finish <= to[1],
      JSON.stringify({ row, from, to }));
    if (lag) assert.ok(Math.abs(start - finish) < .001);
    assert.deepEqual(row.labels, labels);
  }
  await controls.unchanged();
  console.log('PASS timed ADD LABEL: renamed + guarded + off, expiry and idle', capture ? 'Capture' : at);
  return [...fresh, ...extra];
}
