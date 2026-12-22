import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { pushSession } from './e2e-native-push.mjs';

// The on-disk Lag is one second even though its switch is off. Cross the
// would-be deadline, label the still-active interval, then explicitly stop.
export async function verifyDormantLag(options) {
  const { controls, capture, readTimeline, until, at } = options;
  const { before, button, press, wait } = await pushSession(options);
  await expect(button('u')).toHaveAttribute('title', /既定の開始前時間は不明.*再押下で終了/);
  await expect(button('i')).toHaveAttribute('title', /開始前 0\.5 秒、再押下で終了/);
  await expect(button('k')).toHaveAttribute('title', /開始前 0 秒、再押下で終了/);
  await expect(button('o')).toHaveAttribute('title', /自動終了の有効・無効が不明/);
  await expect(button('g')).toHaveAttribute('title', /開始前時間が確定できません/);
  const useKey = !!capture || at > 4;
  const from = await press(0, 'u', true, useKey);
  if (capture) await until(async () =>
    (await capture()).elapsedSeconds > from[1] + 1.5, 'cross disabled deadline');
  await press(4, 'v', false, !useKey);
  await wait('u', true);
  assert.deepEqual((await readTimeline()).instances, before);
  const to = await press(5, 'u', false, !useKey);
  const custom = await press(6, 'i', true, !useKey);
  await press(7, 'b', false, useKey);
  if (capture) await until(async () =>
    (await capture()).elapsedSeconds > custom[1] + 1.5, 'manual custom lead');
  const stop = await press(9, 'i', false, useKey);
  await until(async () => (await readTimeline()).instances.length === before.length + 2,
    'both manual intervals committed');
  const rows = (await readTimeline()).instances;
  const old = new Set(before.map(row => row.id));
  assert.deepEqual(rows.filter(row => old.has(row.id)), before);
  const fresh = rows.filter(row => !old.has(row.id));
  for (const [name, start, end, lead, value] of [
    ['Passage', from, to, 0, 'Inside'], ['Advance', custom, stop, .5, 'Outside'],
  ]) {
    const item = fresh.find(row => row.actionName === name);
    assert.ok(item && item.startTime + lead >= start[0] && item.startTime + lead <= start[1] &&
      item.endTime >= end[0] && item.endTime <= end[1] &&
      item.endTime - item.startTime - lead > 1, JSON.stringify({ item, start, end }));
    assert.deepEqual(item.labels, [{ group: 'Zone', name: value }]);
  }
  await controls.unchanged();
  console.log('PASS dormant Lag: manual stop, custom lead, labels, clicks and keys',
    capture ? 'Capture' : 'playhead ' + at, fresh.map(row => [row.startTime, row.endTime]));
  return fresh;
}
