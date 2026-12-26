import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { pushSession } from './e2e-native-push.mjs';

// The ID reader is itself read by name. A guard samples recording state
// exactly once. It must not run the upstream code or replay its writes.
export async function verifyWriterState(options) {
  const { capture, at, seek, controls, until, readTimeline } = options;
  const { before, button, press, wait } = await pushSession(options, .7);
  const keyboard = !!capture || at === 10;
  const state = value => expect(button('x').locator('output')).toHaveText(value);
  const green = 'rgb(0, 204, 102)';
  await state('0');
  await expect(button('l')).not.toHaveCSS('background-color', green);
  const phase = await press(0, 'u', true, keyboard);
  const opening = await press(1, 'l', true, keyboard);
  await expect(button('l')).toHaveCSS('background-color', green);
  const choice = await press(2, 'g', true, keyboard);
  await state('1');
  const finish = await press(3, 'd', true, !keyboard);
  const choiceEnd = await press(4, 'g', false, !keyboard);
  await state('0');
  const closing = await press(5, 'l', false, !keyboard);
  await expect(button('l')).not.toHaveCSS('background-color', green);
  const phaseEnd = await press(6, 'u', false, !keyboard);
  if (!capture) await seek(at + 1.5);
  await wait('d', false);
  // Same static receiver on a different, timed source. The previous
  // writer is now inactive, so the other arm owns a new tracking slot.
  const restart = await press(13, 'k', true, !keyboard);
  const next = await press(14, 'g', true, !keyboard);
  await state('1');
  const nextEnd = await press(15, 'g', false, keyboard);
  await state('0');
  if (!capture) await seek(at + 5.5);
  await wait('k', false);
  await until(async () => (await readTimeline())?.instances.length === before.length + 6,
    'six saved intervals from state readers');
  const rows = (await readTimeline()).instances;
  const existing = new Set(before.map(row => row.id));
  assert.deepEqual(rows.filter(r => existing.has(r.id)), before);
  const fresh = rows.filter(r => !existing.has(r.id)).sort((a,b) => a.startTime - b.startTime);
  assert.equal(new Set(fresh.map(c => c.id)).size, 6);
  const live = { group: 'Kind', name: 'Live play' };
  const flow = { group: 'Flow', name: 'Open' };
  const inside = { group: 'Choice', name: 'Inside' };
  const kept = { group: 'Outcome', name: 'Kept' };
  const outside = { group: 'Choice', name: 'Outside' };
  const plans = [
    ['Phase', phase, phaseEnd, 0, 0, [live, flow, inside, kept]],
    ['Build up', opening, closing, 0, 0, [flow, inside, kept]],
    ['Decision', choice, choiceEnd, 0, 0, [inside, kept]],
    ['Finish', finish, finish, .25, 3, [kept]],
    ['Restart', restart, restart, .5, 3, [live, {group:'Pace',name:'Quick'}, outside]],
    ['Decision', next, nextEnd, 0, 0, [outside]],
  ];
  // A lead can move the recorded start before another interval.
  for (const [name, from, to, lead, lag, labels] of plans) {
    const row = fresh.find(c => c.actionName === name &&
      c.startTime + lead >= from[0] && c.startTime + lead <= from[1]);
    assert.ok(row && row.endTime > row.startTime &&
      row.endTime - lag >= to[0] && row.endTime - lag <= to[1],
    JSON.stringify({ name, from, to, fresh }));
    assert.deepEqual(row.labels, labels, name);
  }
  await controls.unchanged();
  console.log('PASS writer states: shared PUSH, self color, ID and name guards, six rows',
    capture ? 'Capture' : at, keyboard ? 'keys' : 'clicks');
  return fresh;
}
