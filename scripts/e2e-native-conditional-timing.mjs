import assert from 'node:assert/strict';
import { clickTimedButton, focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

export async function verifyDiagnosticFocus(page, desktop, until, isPaused) {
  await focusShortcutWindow(desktop, page, until);
  const summary = page.locator('summary').filter({ hasText: '実行できない純正リンク' });
  const open = () => summary.evaluate(el => el.parentElement.open);
  assert.equal(await open(), false);
  await summary.focus();
  await page.keyboard.press('Space');
  await until(open, 'Space on a focused summary opens the disclosure');
  assert.equal(await isPaused(), true);
  await summary.click();
  assert.equal(await open(), false);
  assert.equal(await summary.evaluate(el => document.activeElement === el), false);
  await page.keyboard.press('Space');
  await until(async () => !(await isPaused()), 'Space after pointer dismissal plays the package');
  await page.keyboard.press('Space');
  await until(isPaused, 'second Space pauses the package');
  assert.equal(await open(), false);
  console.log('PASS diagnostic keyboard and pointer Space ownership');
}

async function checkTextInput(page, isPaused) {
  const input = await page.evaluateHandle(() => {
    const field = document.createElement('input');
    document.body.append(field);
    field.focus();
    return field;
  });
  try {
    await page.keyboard.press('o');
    await page.keyboard.press('Space');
    await page.keyboard.press('p');
    assert.equal(await input.evaluate(el => el.value), 'o p');
    assert.equal(await isPaused(), true);
  } finally {
    await input.evaluate(el => el.remove());
    await input.dispose();
  }
}

// The click/key roles are reversed on Capture. The paused review clock must
// never determine the start, extension or automatic end on that path.
export async function verifyConditionalTiming(options) {
  const { controls: { page }, desktop, until, capture } = options;
  if (!capture) return exerciseTimers(options);

  // These contacts have a real three-second deadline. Focus the recording
  // window once and observe delivery there, as for the timed label gesture.
  // Do not spend part of the live interval refocusing an already focused
  // Electron window via several main-process round trips per keystroke.
  await focusShortcutWindow(desktop, page, until);
  const receipt = await page.evaluateHandle(() => {
    const events = [];
    const start = performance.now();
    const observe = event => {
      if (event.isTrusted)
        events.push([event.type, performance.now() - start, document.hasFocus(),
          event.type === 'click' ? event.target.closest('[data-code-window-button]')?.dataset.codeWindowButton : null]);
    };
    document.addEventListener('click', observe, true);
    document.addEventListener('keydown', observe, true);
    return () => {
      document.removeEventListener('click', observe, true);
      document.removeEventListener('keydown', observe, true);
      return events;
    };
  });
  let rows;
  let events;
  try {
    rows = await exerciseTimers(options);
  } finally {
    events = await receipt.evaluate(read => read()).catch(() => null);
    await receipt.dispose().catch(() => {});
    console.log('Capture timer input (type, elapsed ms, focus, synthetic target)', JSON.stringify(events));
  }
  assert.deepEqual(events?.map(([type]) => type),
    ['keydown', 'click', 'keydown', 'keydown', 'click', 'click', 'keydown']);
  assert.ok(events.every(([, , focused]) => focused), 'each timer input had document focus');
  const id = key => options.controls.layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === key).id;
  assert.deepEqual(events.filter(([type]) => type === 'click').map(e => e[3]), ['o', 'p', 'i'].map(id));
  assert.ok(events[5][1] - events[1][1] < 3000, 'guard must stop inside the original fixed interval');
  assert.ok(events[6][1] - events[4][1] < 3000, 'stale input must arrive while the extension is active');
  return rows;
}

async function exerciseTimers({ controls, desktop, until, readTimeline, seek, isPaused, at, capture }) {
  const { page, button } = controls;
  const before = (await readTimeline()).instances;
  const press = async (key, pointer) => {
    if (pointer && capture) return clickTimedButton(page, button(key));
    if (pointer) return button(key).click();
    if (!capture) await focusShortcutWindow(desktop, page, until);
    await page.keyboard.press(key);
  };
  const active = (key, expected) => until(() => button(key).evaluate((node, expected) =>
    (node.dataset.codeWindowRecording === 'true') === expected, expected),
  'recording status ' + key + ' ' + expected);
  const highlight = (on) => until(() => button('i').evaluate((node, active) =>
    getComputedStyle(node).backgroundColor === (active ? 'rgb(0, 204, 102)' : 'rgb(102, 51, 0)'),
  on), 'timing source explicit idle and active palette ' + on);
  const titles = async (visible) => {
    for (const [key, name, color] of [['o', 'Fixed Pitch.', 'rgb(0, 204, 102)'], ['p', 'Extend Pitch.', 'rgb(102, 51, 0)']]) {
      await until(() => button(key).evaluate((node, { name, color }) =>
        node.querySelector('[data-code-window-title]')?.textContent === name &&
        getComputedStyle(node).backgroundColor === color,
      { name: visible ? name : '', color: visible ? color : 'rgb(51, 51, 51)' }), 'guarded timer title and palette ' + key);
    }
  };
  const now = async () => (await capture()).elapsedSeconds;
  const time = async (offset, operation) => {
    if (!capture) {
      const point = at - 3 + offset;
      await seek(point);
      await operation();
      return [point - .04, point + .04];
    }
    const low = await now();
    await operation();
    return [low - .5, (await now()) + .1];
  };
  const advance = async (from, seconds) => {
    if (capture) await until(async () => (await now()) >= from[1] + seconds, 'advancing Capture timer');
  };
  await titles(false);
  await highlight(false);
  assert.match(await button('i').getAttribute('title'), /開始前 0\.375 秒、再押下で終了/);
  const start = await time(0, () => press('i', !capture));
  await active('i', true);
  await highlight(true);
  await titles(true);
  assert.match(await button('o').getAttribute('title'), /開始前 0\.625 秒、開始から 3 秒で自動終了（再押下で延長なし）/);
  assert.match(await button('p').getAttribute('title'), /開始前 0 秒、開始から 3 秒で自動終了（再押下で延長）/);
  if (!capture) await checkTextInput(page, isPaused);
  const opened = await time(.5, async () => {
    await press('o', Boolean(capture));
    await press('p', !capture);
  });
  await active('o', true);
  await active('p', true);
  await advance(opened, .8);
  const repeated = await time(1.5, async () => {
    await press('o', !capture);
    await press('p', Boolean(capture));
  });
  const stop = await time(1.875, () => press('i', Boolean(capture)));
  if (capture) console.log('Capture timer windows (seconds)', JSON.stringify({start, opened, repeated, stop}));
  // The fixed timer keeps running throughout these assertions. Verify that
  // both latched results coexist with the released guard in ONE actual frame.
  const ids = ['i', 'o', 'p'].map(key =>
    controls.layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === key).id);
  await until(() => page.locator('[data-code-window-button]').evaluateAll((nodes, ids) => {
    const [guard, fixed, extended] = ids.map(id => {
      const matches = nodes.filter(node => node.dataset.codeWindowButton === id);
      return matches.length === 1 ? matches[0] : undefined;
    });
    const latched = (node, name, color) => node?.dataset.codeWindowRecording === 'true' &&
      node.querySelector('[data-code-window-title]')?.textContent === name &&
      getComputedStyle(node).backgroundColor === color;
    return !!guard && guard.dataset.codeWindowRecording !== 'true' &&
      getComputedStyle(guard).backgroundColor === 'rgb(102, 51, 0)' &&
      latched(fixed, 'Fixed Pitch.', 'rgb(0, 204, 102)') &&
      latched(extended, 'Extend Pitch.', 'rgb(102, 51, 0)');
  }, ids), 'released guard and both running timer titles and palettes');
  await advance(repeated, .7);
  await time(2.5, () => press('p', !capture)); // stale condition must not extend the deadline
  await active('p', true);
  if (!capture) {
    await seek(at + .65);
    await active('o', false);
    await active('p', true);
    await seek(at + 1.75);
  }
  await titles(false);
  await until(async () => (await readTimeline())?.instances.length === before.length + 3,
    'manual + fixed + extended Code, each saved exactly once');
  const after = (await readTimeline()).instances;
  const fresh = after.filter(c => !before.some(previous => previous.id === c.id));
  assert.deepEqual(after.filter(item => !fresh.includes(item)), before);
  assert.equal(fresh.length, 3);
  for (const [name, begin, lead, end, lag] of [
    ['Pitch', start, .375, stop, 0],
    ['Fixed Pitch.', opened, .625, opened, 3],
    ['Extend Pitch.', opened, 0, repeated, 3],
  ]) {
    const clip = fresh.find(item => item.actionName === name);
    assert.ok(clip && clip.startTime + lead >= begin[0] && clip.startTime + lead <= begin[1] &&
      clip.endTime - lag >= end[0] && clip.endTime - lag <= end[1],
    JSON.stringify({ name, clip, begin, end, lead, lag }));
    if (name === 'Fixed Pitch.') assert.ok(Math.abs(clip.endTime - clip.startTime - 3.625) < .001);
    assert.deepEqual(clip.labels ?? [], []);
  }
  await controls.unchanged();
  console.log('PASS guarded timers', capture ? 'Capture' : 'playhead ' + at, fresh.map(c => [c.startTime, c.endTime]));
  return fresh;
}
