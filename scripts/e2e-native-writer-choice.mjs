import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { pushSession } from './e2e-native-push.mjs';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

export async function verifyWriterChoice(options) {
  const { capture, at, controls, desktop, readTimeline, until } = options;
  const { before, button, press, page } = await pushSession(options, .55);
  const key = !!capture || at === 10;
  await expect(button('o')).toContainText('Inside');
  const lamp = page.locator('output').filter({ hasText: 'Tracking' });
  await expect(lamp).toHaveCSS('color', 'rgb(0, 0, 255)');
  const session = await press(0, 's', true, key);
  const idle = await press(1, 'd', true, !key);
  if (!key) {
    await focusShortcutWindow(desktop, page, until);
    await page.keyboard.press('o');
  } else await button('o').click();
  const idleEnd = await press(2, 'd', false, key);
  const lead = await press(3, 'm', true, key);
  await expect(lamp).toHaveCSS('color', 'rgb(255, 0, 0)');
  const hold = await press(4, 'j', true, !key);
  const locked = await press(5, 'd', true, key);
  const lockedEnd = await press(6, 'd', false, !key);
  const holdEnd = await press(7, 'j', false, key);
  const ready = await press(8, 'd', true, key);
  await expect(button('o')).toContainText('Wide, left');
  if (key) {
    await focusShortcutWindow(desktop, page, until);
    await page.keyboard.press('o');
  } else await button('o').click();
  const readyEnd = await press(9, 'd', false, !key);
  const leadEnd = await press(10, 'm', false, !key);
  const sessionEnd = await press(11, 's', false, key);
  await until(async () => (await readTimeline())?.instances.length === before.length + 6,
    'Conditional label choices saved');
  const rows = (await readTimeline()).instances;
  const existing = new Set(before.map(row => row.id));
  assert.deepEqual(rows.filter(r => existing.has(r.id)), before);
  const fresh = rows.filter(r => !existing.has(r.id));
  assert.equal(new Set(fresh.map(c => c.id)).size, 6);
  const inside = {group:'Observed',name:'Inside'};
  const wide = {group:'Observed',name:'Wide, left'};
  const narrowPanel = {group:'Review narrow',name:'Inside'};
  const widePanel = {group:'Review wide',name:'Wide, left'};
  // The long-running row keeps its first tracked value across a state
  // change. Manual labels reflect the state at each press.
  const matched = new Set();
  for (const [name, from, to, labels] of [
    ['Phase run',session,sessionEnd,[narrowPanel,widePanel,inside]],
    ['Event result',idle,idleEnd,[narrowPanel,inside]],
    ['Direction',lead,leadEnd,[widePanel,wide]],
    ['Lock',hold,holdEnd,[]],
    ['Event result',locked,lockedEnd,[]],
    ['Event result',ready,readyEnd,[widePanel,wide]],
  ]) {
    const matches = fresh.filter(row => {
      const start = row.startTime + (name === 'Event result' ? .25 : 0);
      return row.actionName === name && row.endTime > row.startTime &&
        start >= from[0] && start <= from[1] && row.endTime >= to[0] && row.endTime <= to[1];
    });
    assert.equal(matches.length, 1, JSON.stringify({name,from,to,fresh}));
    const [row] = matches;
    matched.add(row.id);
    assert.deepEqual(row.labels ?? [], labels, name);
  }
  assert.equal(matched.size, 6);
  await expect(lamp).toHaveCSS('color', 'rgb(0, 0, 255)');
  await controls.unchanged();
  console.log('PASS writer choices: two values, one suppressed write, six intervals',
    capture ? 'Capture' : at, key ? 'keys' : 'clicks');
  return fresh;
}
