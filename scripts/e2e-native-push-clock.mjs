import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

export async function verifyPushClock({
  controls,
  desktop,
  readTimeline,
  until,
  capture,
  seek,
  timeline,
  at,
  isPaused,
  recordedVideo,
}) {
  const { page, button } = controls;
  const before = (await readTimeline()).instances;
  const wait = (id, on) =>
    until(
      () =>
        button(id).evaluate(
          (node, expected) =>
            (node.dataset.codeWindowRecording === 'true') === expected,
          on,
        ),
      'PUSH clock ' + id + ' ' + on,
    );
  const start = async (id, key) => {
    if (key) {
      await focusShortcutWindow(desktop, page, until);
      await page.keyboard.press(id);
    } else await button(id).click();
    await wait(id, true);
  };
  const space = async () => {
    await focusShortcutWindow(desktop, timeline, until);
    await timeline.keyboard.press('Space');
  };
  const keyboard = !!capture || at > 4;
  if (!capture) {
    await seek(at - 3);
    await start('u', !keyboard);
    await seek(at - 1);
    // Jumping past a deadline must not open an interval.
    await wait('k', false);
    await page
      .getByRole('button', { name: '記録中のコードをすべて取り消す' })
      .click();
    await wait('u', false);
    assert.deepEqual((await readTimeline()).instances, before);
    if (recordedVideo) {
      // Reverse through part of the previous second, then play across the
      // original deadline. No explicit forward seek may cancel it for us.
      await start('u', false);
      await focusShortcutWindow(desktop, timeline, until);
      await timeline.keyboard.down('ArrowLeft');
      try {
        await until(
          () =>
            recordedVideo.evaluate((v, t) => v.currentTime < t - 0.1, at - 1),
          'rewind pending PUSH',
        );
      } finally {
        await timeline.keyboard.up('ArrowLeft');
      }
      await until(
        () => recordedVideo.evaluate((v) => v.paused && !v.seeking),
        'settle rewind',
      );
      await space();
      await until(
        () => recordedVideo.evaluate((v, t) => v.currentTime > t + 0.3, at),
        'cross cancelled deadline',
      );
      await space();
      await until(isPaused, 'pause after rewind');
      await wait('k', false);
      await page
        .getByRole('button', { name: '記録中のコードをすべて取り消す' })
        .click();
      await wait('u', false);
      assert.deepEqual((await readTimeline()).instances, before);
    }
    await seek(at - 3);
  }
  const low = capture ? (await capture()).elapsedSeconds - 0.5 : at - 3 - 0.04;
  await start('o', !keyboard);
  await start('u', keyboard);
  await start('g', !keyboard);
  const high = capture ? (await capture()).elapsedSeconds + 0.1 : at - 3 + 0.04;
  if (!capture) {
    await sleep(1150);
    assert.ok(await isPaused());
    await wait('k', false);
    await space();
    await until(async () => !(await isPaused()), 'play to advance PUSH');
  }
  if (recordedVideo) {
    await timeline.keyboard.down('ArrowRight');
    try {
      await until(
        () =>
          recordedVideo.evaluate((v) => v.playbackRate === 0.5 && !v.paused),
        'half speed PUSH',
      );
      await wait('k', true);
    } finally {
      await timeline.keyboard.up('ArrowRight');
    }
    await until(
      () => recordedVideo.evaluate((v) => v.playbackRate === 1 && !v.paused),
      'restore PUSH rate',
    );
    console.log('PASS delayed PUSH reverse cancellation and half speed');
  } else await wait('k', true);
  await wait('l', true);
  await wait('i', true);
  await wait('o', false);
  if (!capture) {
    await space();
    await until(isPaused, 'pause after delayed PUSH');
  }
  await page
    .getByRole('button', { name: '記録中のコードをすべて確定' })
    .click();
  for (const id of ['u', 'g', 'k', 'l', 'i']) await wait(id, false);
  await until(
    async () => (await readTimeline())?.instances.length === before.length + 6,
    'six PUSH clock intervals on disk',
  );
  const saved = (await readTimeline()).instances;
  const fresh = saved.filter((c) => !before.some((old) => old.id === c.id));
  assert.deepEqual(
    saved.filter((c) => !fresh.includes(c)),
    before,
  );
  assert.equal(new Set(fresh.map((c) => c.id)).size, 6);
  for (const c of fresh) assert.ok(c.startTime < c.endTime);
  const get = (name) => fresh.find((c) => c.actionName === name);
  for (const name of ['Start sequence', 'Signal', 'Timed interval']) {
    const t = get(name).startTime;
    assert.ok(t >= low && t <= high, JSON.stringify({ name, t, low, high }));
  }
  const delta = (actual, expected) =>
    assert.ok(
      Math.abs(actual - expected) < 0.001,
      JSON.stringify({ actual, expected }),
    );
  const root = get('Start sequence').startTime;
  delta(get('Lane one').startTime, root + 0.75);
  delta(get('Lane two').startTime, root + 2);
  delta(get('Trail').startTime, root + 2);
  delta(get('Timed interval').endTime, get('Signal').startTime + 3);
  await controls.unchanged();
  console.log(
    'PASS delayed PUSH: chain, lead and stop on disk',
    capture ? 'Capture' : 'playhead ' + at,
  );
  return fresh;
}
