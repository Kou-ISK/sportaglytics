import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { pushSession } from './e2e-native-push.mjs';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

// Three presses of the same imported Code. A leading EXIT suppresses
// the label program, never the recording itself or a different window.
export async function verifyWriterExit(options) {
  const { capture, at, controls, desktop, readTimeline, until } = options;
  const { before, button, press, page } = await pushSession(options, .55);
  const key = !!capture || at === 10;
  await expect(button('o')).toContainText('Lead / source');
  const session = await press(0, 's', true, key);
  const idle = await press(1, 'd', true, !key);
  const idleEnd = await press(2, 'd', false, key);
  const lead = await press(3, 'm', true, key);
  const hold = await press(4, 'j', true, !key);
  const locked = await press(5, 'd', true, key);
  const lockedEnd = await press(6, 'd', false, !key);
  const holdEnd = await press(7, 'j', false, key);
  const ready = await press(8, 'd', true, key);
  if (key) {
    await focusShortcutWindow(desktop, page, until);
    await page.keyboard.press('o');
  } else await button('o').click();
  const readyEnd = await press(9, 'd', false, !key);
  const leadEnd = await press(10, 'm', false, !key);
  const sessionEnd = await press(11, 's', false, key);
  await until(async () => (await readTimeline())?.instances.length === before.length + 6,
    'EXIT guards and identity labels saved');
  const rows = (await readTimeline()).instances;
  const existing = new Set(before.map(row => row.id));
  assert.deepEqual(rows.filter(r => existing.has(r.id)), before);
  const fresh = rows.filter(r => !existing.has(r.id));
  assert.equal(new Set(fresh.map(c => c.id)).size, 6);
  const entry = {group:'Start',name:'Entry'};
  const panel = {group:'Panel',name:'Lead / source'};
  const applied = [
    {group:'From',name:'Lead'}, {group:'Ref',name:'source'},
    {group:'',name:'Mark / mark'},
  ];
  // A lead can put the saved start ahead of the preceding operation.
  const matched = new Set();
  for (const [name, from, to, labels] of [
    ['Session',session,sessionEnd,[panel,entry,...applied]],
    ['Mark',idle,idleEnd,[]],
    ['Lead',lead,leadEnd,[panel,entry,...applied]],
    ['Hold',hold,holdEnd,[]],
    ['Mark',locked,lockedEnd,[]],
    ['Mark',ready,readyEnd,[panel,...applied]],
  ]) {
    const matches = fresh.filter(row => {
      const start = row.startTime + (name === 'Mark' ? .25 : 0);
      return row.actionName === name && row.endTime > row.startTime &&
        start >= from[0] && start <= from[1] && row.endTime >= to[0] && row.endTime <= to[1];
    });
    assert.equal(matches.length, 1, JSON.stringify({name,from,to,fresh}));
    const [row] = matches;
    matched.add(row.id);
    assert.deepEqual(row.labels ?? [], labels, name);
  }
  assert.equal(matched.size, 6);
  await controls.unchanged();
  console.log('PASS writer EXIT: two suppressed writes, one complete, six intervals',
    capture ? 'Capture' : at, key ? 'keys' : 'clicks');
  return fresh;
}
