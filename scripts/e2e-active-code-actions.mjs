import assert from 'node:assert/strict';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

// Use the original archive (or its saved copy), never a fabricated IPC command.
// Both laps start the same manual, fixed and reactivatable codes. Only the
// second lap may produce clips. Its third row must not inherit the first label.
export async function verifyActiveCodeActions({ controls, desktop, until, readTimeline, seek, at, capture }) {
  const { page, button } = controls;
  const before = (await readTimeline()).instances;
  const close = page.getByRole('button', { name: '記録中のコードをすべて確定' });
  const cancel = page.getByRole('button', { name: '記録中のコードをすべて取り消す' });
  const key = async (name) => {
    await focusShortcutWindow(desktop, page, until);
    await page.keyboard.press(name);
  };
  const check = async (ids, active) => {
    for (const id of ids)
      await until(() => button(id).evaluate((el, active) =>
        (el.dataset.codeWindowRecording === 'true') === active, active),
      'bulk recording state ' + id + ' ' + active);
  };
  const now = async () => (await capture()).elapsedSeconds;
  const clock = async (offset, fn) => {
    if (!capture) {
      const time = at - 2 + offset;
      await seek(time);
      await fn();
      return [time - .04, time + .04];
    }
    const low = await now();
    await fn();
    return [low - .5, await now() + .1];
  };
  const pointer = at === 16;
  const begin = async (cancelLap) => {
    const first = await clock(0, async () => {
      if (capture) await key('i');
      else await button('i').click();
      await check('i', true);
      assert.match(await close.innerText(), /Tab/i);
      assert.match(await cancel.innerText(), /Esc/i);
    });
    const others = await clock(.5, async () => {
      await key('o');
      await check('o', true);
      if (!cancelLap) await button('g').click();
      await button('p').click();
      await check('p', true);
      if (cancelLap) await key('g');
    });
    return { first, others };
  };
  await begin(true);
  if (!capture) {
    const field = await page.evaluateHandle(() => {
      const el = document.createElement('input');
      document.body.append(el);
      el.focus();
      return el;
    });
    try {
      await key('Escape');
      await key('Tab');
      await check('iop', true);
    } finally {
      await field.evaluate(el => el.remove());
      await field.dispose();
    }
    await page.evaluate(() => document.body.focus());
    // Explicitly restore workspace focus via a neutral non-recording control.
    const summary = page.locator('summary').filter({ hasText: '実行できない純正リンク' });
    await summary.click();
    await summary.click();
  }
  if (pointer) await cancel.click();
  else await key('Escape');
  await check('iop', false);
  await close.waitFor({ state: 'detached' });
  assert.deepEqual((await readTimeline()).instances, before);

  const { first, others } = await begin(false);
  if (capture) await until(async () => (await now()) > others[1] + .6, 'advance before Tab');
  const end = await clock(1.5, () => pointer ? close.click() : key('Tab'));
  await check('iop', false);
  await until(async () => (await readTimeline())?.instances.length === before.length + 3,
    'three closed codes saved together');
  const saved = (await readTimeline()).instances;
  const fresh = saved.filter(c => !before.some(old => old.id === c.id));
  assert.deepEqual(saved.filter(c => !fresh.includes(c)), before);
  assert.equal(fresh.length, 3);
  assert.equal(new Set(fresh.map(c => c.endTime)).size, 1);
  for (const [name, lead, start] of [
    ['Pitch', .375, first], ['Fixed Pitch.', .625, others], ['Extend Pitch.', 0, others],
  ]) {
    const row = fresh.find(c => c.actionName === name);
    assert.ok(row && row.startTime + lead >= start[0] && row.startTime + lead <= start[1] &&
      row.endTime >= end[0] && row.endTime <= end[1], JSON.stringify({ name, row, start, end }));
    assert.deepEqual(row.labels ?? [], name === 'Extend Pitch.' ? [] : [{ group: 'Play', name: 'Pass' }]);
  }
  await controls.unchanged();
  console.log('PASS Code Window cancel + close', capture ? 'Capture' : 'playhead ' + at,
    pointer ? 'toolbar' : 'keys', fresh.map(c => [c.startTime, c.endTime]));
  return fresh;
}
