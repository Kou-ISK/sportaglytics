import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { pushSession } from './e2e-native-push.mjs';

// The capture and rewind passes share a document. After a cold start an
// operator can add earlier markers, so compute expectations from saved rows.
export async function verifyPeriodLabels(options) {
  const { controls, desktop, readTimeline, until, capture, at } = options;
  const { before, button, press, page } = await pushSession(options);
  const previous = new Set(before.map(row => row.id));
  const read = async n => {
    await until(async () => (await readTimeline())?.instances.length === before.length + n,
      'confirmed period rows ' + n);
    return (await readTimeline()).instances;
  };
  const matches = async rows => {
    const starts = rows.filter(c => c.actionName === 'Boundary mark').map(c => c.startTime);
    if (!starts.length) {
      for (const key of ['j', 'o']) await expect(button(key)).toHaveAttribute('title', /条件待ち/);
      return;
    }
    const ticks = rows.filter(c => c.actionName === 'Pulse row');
    const latest = Math.max(...starts);
    const full = 'Opening ' + (2 + ticks.length);
    const current = latest === Math.min(...starts) ? full :
      'Closing ' + (21 + ticks.filter(c => c.startTime > latest).length);
    await expect(button('j').locator('[data-code-window-title]')).toHaveText(full);
    await expect(button('o').locator('[data-code-window-title]')).toHaveText(current);
    return [full, current];
  };
  await matches(before);
  const checkClock = (row, start, stop) => {
    assert.ok(row.startTime < row.endTime &&
      row.startTime >= start[0] && row.startTime <= start[1] &&
      row.endTime >= stop[0] && row.endTime <= stop[1],
    JSON.stringify({ row, start, stop }));
  };
  for (const round of [0, 1]) {
    const i = round * 6;
    const keyboard = Boolean(round) !== (!!capture || at === 10);
    const mark = await press(i, 's', true, keyboard);
    const markEnd = await press(i + 1, 's', false, !keyboard);
    const marked = await read(round * 3 + 1);
    await matches(marked);
    const tick = await press(i + 2, 'm', true, !keyboard);
    const tickEnd = await press(i + 3, 'm', false, keyboard);
    const committed = await read(round * 3 + 2);
    const [full, current] = await matches(committed);
    const begin = await press(i + 4, 'd', true, keyboard);
    for (const [key, byKey] of [['j', keyboard], ['o', !keyboard]]) {
      if (byKey) {
        await focusShortcutWindow(desktop, page, until);
        await page.keyboard.press(key);
      } else await button(key).click();
    }
    const end = await press(i + 5, 'd', false, !keyboard);
    const saved = await read(round * 3 + 3);
    const event = saved.find(c => !committed.some(x => x.id === c.id));
    assert.equal(event.actionName, 'Tagged play');
    const boundary = marked.filter(c => !previous.has(c.id) && c.actionName === 'Boundary mark')
      .sort((a,b) => b.startTime - a.startTime)[0];
    const pulse = committed.find(c => !marked.some(x => x.id === c.id));
    assert.equal(pulse.actionName, 'Pulse row');
    checkClock(boundary, mark, markEnd);
    checkClock(pulse, tick, tickEnd);
    checkClock(event, begin, end);
    assert.deepEqual(event.labels, [
      {group: 'All pulses', name: full}, {group: 'Current period', name: current},
    ]);
  }
  const rows = await read(6);
  assert.deepEqual(rows.filter(c => previous.has(c.id)), before);
  const fresh = rows.filter(c => !previous.has(c.id));
  assert.equal(new Set(fresh.map(c => c.id)).size, 6);
  await controls.unchanged();
  console.log('PASS period labels: two boundaries, committed counts, both groups by click/key, source unchanged', capture ? 'Capture' : at);
  return fresh;
}
