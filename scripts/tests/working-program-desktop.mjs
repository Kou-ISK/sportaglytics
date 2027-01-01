import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { expect } from 'playwright/test';
import { linkedPosition } from '../e2e-mixed-authoring.mjs';

// One generated keyed archive across actual menu opens. No materialized
// execution privileges or archive edits are supplied by the test.
export async function workingProgramDesktop({
  view,
  stop,
  saved,
  openWindow,
  source,
  raw,
  readTimeline,
  windows,
}) {
  const load = async () => JSON.parse(await readFile(saved, 'utf8')).layout;
  const original = await load();
  const button = (id) =>
    view.code.locator('[data-code-window-button="' + id + '"]');
  const field = (key) =>
    button(original.buttons.find((b) => b.scriptIdentifier === key).id);
  const click = (name) =>
    view.code.getByRole('button', { name, exact: true }).click();
  const seek = async (time) => {
    const previous = await linkedPosition(view.code);
    const timeline = windows().find((p) => p.url().endsWith('#/timeline'));
    await timeline.evaluate(
      (t) =>
        window.electronAPI.timelineWindow.sendCommand({
          type: 'seek',
          time: t,
        }),
      time,
    );
    await view.main.waitForFunction((t) => {
      const v = document.querySelector('#video_0 video');
      return v.paused && !v.seeking && Math.abs(v.currentTime - t) < 0.03;
    }, time);
    await expect
      .poll(() => linkedPosition(view.code))
      .toBeGreaterThan(previous);
  };
  const active = (control) =>
    expect(control).toHaveAttribute('data-code-window-recording', 'true');
  const period = async () => {
    await field('p1').click();
    await expect(field('p1')).toHaveCSS('background-color', 'rgb(255, 0, 0)');
  };
  await view.code.getByText(/コードモードの連動は保存構造からの推定/).waitFor();
  await period();
  await click('編集');
  await click('アクションボタンを追加');
  const form = view.code.getByRole('dialog');
  await form.getByLabel('アクション名').fill('Camera');
  await form.getByRole('button', { name: '追加', exact: true }).click();
  await form.waitFor({ state: 'detached' });
  await click('保存');
  await expect
    .poll(async () => (await load()).buttons.length)
    .toBe(original.buttons.length + 1);
  const edited = await load();
  assert.deepEqual(edited.buttons.slice(0, -1), original.buttons);
  assert.deepEqual(edited.nativeDraft, original.nativeDraft);
  const camera = edited.buttons.at(-1).id;
  await stop();
  view = await openWindow(saved);
  await click('コード');
  await seek(1);
  await button(camera).click();
  await active(button(camera));
  await period();
  await seek(2);
  await view.code.keyboard.press('a');
  await active(field('source'));
  await seek(3);
  await expect(field('decision')).toContainText('Matched');
  await view.code.keyboard.press('j');
  await seek(4);
  await field('second').click();
  await active(field('second'));
  await seek(5);
  await expect(field('decision')).not.toContainText('Matched');
  await field('p1').click();
  await field('p2').click();
  await expect(field('p2')).toHaveCSS('background-color', 'rgb(255, 0, 0)');
  await expect(field('decision')).toContainText('Matched');
  await field('decision').click();
  await seek(7);
  await view.code.keyboard.press('b');
  await expect
    .poll(async () => (await readTimeline()).instances.length)
    .toBe(4);
  await seek(8);
  await button(camera).click();
  await expect
    .poll(async () => (await readTimeline()).instances.length)
    .toBe(5);
  await stop();
  const persisted = await readTimeline();
  const events = persisted.instances.filter((i) => i.actionName !== 'Lineout');
  for (const [row, start, end, expected] of [
    ['A', 2, 4, ['Early', 'Match', 'Matched', 'Yes']],
    ['B', 4, 7, ['Early', 'Late', 'Matched', 'Other B']],
    ['Camera', 1, 8, ['Matched']],
  ]) {
    const event = events.find((i) => i.actionName === row);
    assert.ok(
      event &&
        Math.abs(event.startTime - start) < 0.03 &&
        Math.abs(event.endTime - end) < 0.03,
      row,
    );
    assert.deepEqual((event.labels ?? []).map((l) => l.name).sort(), expected);
  }
  view = await openWindow(source);
  for (const name of ['コード', 'ラベル']) {
    await click(name);
    await expect(field('portion').locator('output')).toHaveText('40%');
    await expect(
      field('fractions').locator('[aria-label^="系列"]'),
    ).toHaveAttribute('aria-label', /One 40%.*Two 60%/);
  }
  await stop();
  assert.deepEqual((await readTimeline()).instances, persisted.instances);
  assert.deepEqual(await load(), edited);
  assert.deepEqual(await readFile(source), raw);
  console.log(
    'PASS verified window, managed edit, independent row, period labels, series and cold reopen',
  );
}
