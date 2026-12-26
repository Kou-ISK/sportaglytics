import assert from 'node:assert/strict';
import { clickTimedButton, focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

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
  const note = page.getByRole('button', { name: '記録中のメモ', exact: true });
  const dialog = page.getByRole('dialog', { name: '記録中のメモ' });
  const field = dialog.getByRole('textbox', { name: '場面のメモ' });
  const confirmed = '前進 i g';
  const enterNote = async (cancelLap) => {
    if (cancelLap || pointer) await note.click();
    else await key('Control+Equal');
    await field.waitFor();
    await until(() => field.evaluate(el => document.activeElement === el), 'note has focus');
    assert.equal(await field.inputValue(), '', 'a new activation starts clean');
    await page.keyboard.insertText(cancelLap ? 'discard' : '前進');
    for (const k of ['Space','i','Space','g']) await page.keyboard.press(k);
    assert.equal(await field.inputValue(), cancelLap ? 'discard i g' : confirmed);
    await check('i',true);
    if (!capture && !cancelLap) {
      // A composition confirmation can arrive without keyCode 229. Only
      // the following user Enter applies the note to the live interval.
      await field.evaluate(el => {
        el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles:true }));
        el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true,cancelable:true}));
        el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));
      });
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      assert.equal(await page.locator('[data-pending-note]').getAttribute('data-pending-note'), 'false');
      assert.equal(await field.inputValue(), confirmed);
      await check('i',true);
      console.log('PASS live note composition: conversion Enter left the note uncommitted');
    }
    await page.keyboard.press('Enter');
    await dialog.waitFor({state:'detached'});
    await check('i',true);
    await until(() => note.evaluate(el => el.getAttribute('data-pending-note')==='true'), 'owner accepted live note');
    assert.deepEqual((await readTimeline()).instances,before);
  };
  // Focus once per timed sequence. Re-focusing the same window before both
  // the label and Escape/Tab can itself outlast a real three-second code.
  const timedPointer = id => capture ? clickTimedButton(page, button(id)) : button(id).click();
  const endGesture = shortcut => capture ? page.keyboard.press(shortcut) : key(shortcut);
  const verifyDelivery = async (receipt, shortcut) => {
    if (!capture) return;
    const events = await receipt.evaluate(read => read());
    await receipt.dispose();
    console.log('Capture bulk input', shortcut, JSON.stringify(events));
    const id = key => controls.layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === key).id;
    const targets = shortcut === 'Escape' ? ['o', id('p'), 'g', 'Escape'] : ['o', id('g'), id('p'), 'Tab'];
    assert.deepEqual(events.map(e => e.target), targets);
    assert.ok(events.every(e => e.focus));
    assert.ok(events.at(-1).at - events[0].at < 3000, 'bulk input must precede automatic completion');
  };
  const begin = async (cancelLap) => {
    const first = await clock(0, async () => {
      if (capture) await key('i');
      else await button('i').click();
      await check('i', true);
      assert.match(await close.innerText(), /Tab/i);
      assert.match(await cancel.innerText(), /Esc/i);
    });
    await enterNote(cancelLap);
    if (capture) await focusShortcutWindow(desktop, page, until);
    const receipt = capture && await page.evaluateHandle(() => {
      const events = [];
      const observe = event => {
        if (!event.isTrusted) return;
        const target = event.type === 'click'
          ? event.target.closest('[data-code-window-button]')?.dataset.codeWindowButton
          : ['o', 'g', 'Escape', 'Tab'].includes(event.key) ? event.key : 'other';
        events.push({target, focus: document.hasFocus(), at: performance.now()});
      };
      for (const type of ['click', 'keydown']) window.addEventListener(type, observe, true);
      return () => {
        for (const type of ['click', 'keydown']) window.removeEventListener(type, observe, true);
        return events;
      };
    });
    const others = await clock(.5, async () => {
      if (capture) await page.keyboard.press('o');
      else await key('o');
      await check('o', true);
      if (!cancelLap) await timedPointer('g');
      await timedPointer('p');
      await check('p', true);
      if (cancelLap) {
        if (capture) await page.keyboard.press('g');
        else await key('g');
      }
    });
    if (!capture && !cancelLap) {
      await note.click();
      await dialog.getByRole('button', { name: 'Fixed Pitch.', exact: true }).click();
      await field.fill('別の場面');
      await dialog.getByRole('button', {name:'メモを反映'}).click();
      await dialog.waitFor({state:'detached'});
      await note.click();
      await dialog.getByRole('button', { name: 'Pitch', exact: true }).click();
      assert.equal(await field.inputValue(), confirmed);
      await field.fill('do not save');
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'detached'});
      await check('iop', true);
    }
    return { first, others, receipt };
  };
  const cancelled = await begin(true);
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
  else await endGesture('Escape');
  await verifyDelivery(cancelled.receipt, 'Escape');
  await check('iop', false);
  await close.waitFor({ state: 'detached' });
  assert.deepEqual((await readTimeline()).instances, before);

  const { first, others, receipt } = await begin(false);
  if (capture) await until(async () => (await now()) > others[1] + .6, 'advance before Tab');
  const end = await clock(1.5, () => pointer ? close.click() : endGesture('Tab'));
  // Inspection time is outside the allowed interval for the saved end.
  await verifyDelivery(receipt, 'Tab');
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
    const expected = name === 'Pitch' ? confirmed :
      !capture && name === 'Fixed Pitch.' ? '別の場面' : '';
    assert.equal(row.memo ?? '', expected, 'only the chosen active instance receives the note');
    assert.deepEqual(row.labels ?? [], name === 'Extend Pitch.' ? [] : [{ group: 'Play', name: 'Pass' }]);
  }
  await controls.unchanged();
  console.log('PASS live notes: edit, input isolation, cancel, targeted memo and labels', capture ? 'Capture' : 'playhead ' + at);
  console.log('PASS Code Window cancel + close', capture ? 'Capture' : 'playhead ' + at,
    pointer ? 'toolbar' : 'keys', fresh.map(c => [c.startTime, c.endTime]));
  return fresh;
}
