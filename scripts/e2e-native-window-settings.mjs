import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { pushSession } from './e2e-native-push.mjs';

// The two button presses are disjoint. Only the window's saved Lead makes
// the resulting ranges overlap. Test the second write, not an import merge.
export async function verifyWindowSettings(options, join) {
  const { controls, readTimeline, until, capture, at } = options;
  const { page, before, press } = await pushSession(options);
  const draft = controls.layout.nativeDraft;
  assert.equal(draft.mergeInstancesDuringCoding, join);
  assert.equal(draft.isReadOnly, join);
  assert.equal(draft.windowOpacityRaw, .625);
  const edit = page.getByRole('button', { name: '編集', exact: true });
  if (join) {
    await expect(edit).toBeDisabled();
    await expect(page.getByText(/同じ行で重なる区間は記録時に結合/)).toBeVisible();
  } else await expect(edit).toBeEnabled();
  const ids = new Set(before.map(item => item.id));
  const fresh = async () => (await readTimeline()).instances.filter(item => !ids.has(item.id));
  const keyboard = Boolean(capture) || at > 4;
  const start = await press(3, 'u', true, keyboard);
  await press(4, 'v', false, !keyboard);
  await press(5, 'u', false, !keyboard);
  await until(async () => (await fresh()).length === 1, 'first settings interval');
  const first = (await fresh())[0];
  assert.deepEqual(first.labels, [{ group: 'Zone', name: 'Inside' }]);
  const next = await press(6, 'u', true, !keyboard);
  assert.ok(next[1] - 2.5 < first.endTime, 'second interval must actually overlap');
  await press(7, 'b', false, keyboard);
  const stop = await press(8, 'u', false, keyboard);
  await until(async () => (await fresh()).some(item => item.endTime > first.endTime),
    'second overlapping interval persisted');
  const rows = await fresh();
  assert.equal(rows.length, join ? 1 : 2);
  assert.equal(rows[0].id, first.id);
  assert.ok(first.startTime >= Math.max(0, start[0] - 2.5) &&
    first.startTime <= Math.max(0, start[1] - 2.5));
  assert.equal(rows[0].startTime, first.startTime);
  assert.ok(rows.at(-1).endTime >= stop[0] && rows.at(-1).endTime <= stop[1]);
  assert.deepEqual(rows.flatMap(row => row.labels), [
    { group: 'Zone', name: 'Inside' }, { group: 'Zone', name: 'Outside' },
  ]);
  if (!join) {
    assert.deepEqual(rows[0], first);
    assert.ok(rows[1].startTime < first.endTime);
  }
  assert.deepEqual((await readTimeline()).instances.filter(row => ids.has(row.id)), before);
  const count = (await readTimeline()).instances.filter(row => row.actionName === first.actionName).length;
  await expect(controls.button('u').locator('output')).toHaveText(String(count));
  if (join && !capture) {
    await page.getByRole('button', { name: 'Report', exact: true }).click();
    await expect(page.getByRole('button', { name: '保存', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: '別名保存', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: '割当を編集' })).toBeDisabled();
    await expect(page.getByRole('region', { name: first.actionName })).toContainText(count + '件');
    await page.getByRole('button', { name: 'コード', exact: true }).click();
  }
  await controls.unchanged();
  console.log('PASS native window settings', capture ? 'Capture' : 'playhead ' + at,
    join ? 'read-only, one union' : 'editable, two overlaps', rows.map(row => [row.startTime, row.endTime]));
  return rows;
}
