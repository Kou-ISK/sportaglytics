import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { expect } from 'playwright/test';
import { linkedPosition } from '../e2e-mixed-authoring.mjs';

export async function directDesktop({
  view,
  stop,
  saved,
  openWindow,
  source,
  raw,
  readTimeline,
  windows,
}) {
  const file = async () => JSON.parse(await fs.readFile(saved, 'utf8'));
  const original = await file();
  const ids = original.layout.buttons.map((b) => b.id);
  const canvas = (i) =>
    view.code.locator('[data-code-window-button="' + ids[i] + '"]');
  const ready = async () => {
    view.code.setDefaultTimeout(10000);
    await view.code
      .getByText(/コードモードの連動は保存構造からの推定/)
      .waitFor();
    await canvas(0).waitFor();
  };
  if (process.argv.includes('--unsupported-profile')) {
    await view.code.getByText(/確認できない純正リンクは停止中/).waitFor();
    await view.code
      .getByRole('button', { name: 'コード', exact: true })
      .click();
    await canvas(0).waitFor();
    await view.code.keyboard.press('a');
    await view.code.keyboard.press('b');
    await stop();
    assert.equal((await readTimeline()).instances.length, 2);
    assert.deepEqual(await fs.readFile(source), raw);
    console.log('PASS unknown version remains inactive');
    return;
  }
  await ready();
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
      return v.paused && !v.seeking && Math.abs(v.currentTime - t) < 0.05;
    }, time);
    // The detached writer can still hold the previous command token even
    // after the video has settled. Send each real input exactly once.
    await expect.poll(() => linkedPosition(view.code)).toBeGreaterThan(previous);
  };
  const space = async () => {
    await view.code.keyboard.press('Space');
    await view.main.waitForFunction(
      () => !document.querySelector('#video_0 video').paused,
      null,
      { timeout: 5000 },
    );
    await view.code.keyboard.press('Space');
    await view.main.waitForFunction(
      () => document.querySelector('#video_0 video').paused,
      null,
      { timeout: 5000 },
    );
  };
  await space();
  if (process.argv.includes('--blocked-scope')) {
    await view.code.getByText(/ラベルの付与条件に矛盾/).waitFor();
    await seek(2);
    await view.code.keyboard.press('a');
    await canvas(0).locator('svg').first().waitFor();
    await seek(3);
    // A genuine pointer click on the disabled control's location.
    const point = await canvas(3).boundingBox();
    assert.ok(point);
    await view.code.mouse.click(
      point.x + point.width / 2,
      point.y + point.height / 2,
    );
    await seek(4);
    await view.code.keyboard.press('a');
    await expect
      .poll(async () => (await readTimeline()).instances.length)
      .toBe(3);
    await stop();
    const added = (await readTimeline()).instances.filter(
      (r) => r.actionName !== 'Lineout',
    );
    assert.equal(added.length, 1);
    assert.equal(added[0].actionName, 'A');
    assert.deepEqual(added[0].labels ?? [], []);
    assert.ok(
      Math.abs(added[0].startTime - 2) < 0.05 &&
        Math.abs(added[0].endTime - 4) < 0.05,
    );
    assert.deepEqual(await fs.readFile(source), raw);
    console.log('PASS grouped refusal and no downstream code or label');
    return;
  }
  await seek(2);
  await view.code.keyboard.press('a');
  await canvas(0).locator('svg').first().waitFor();
  await seek(6);
  await canvas(2).click();
  await canvas(1).locator('svg').first().waitFor();
  await seek(7);
  await view.code.keyboard.press('b');
  await canvas(1).locator('svg').first().waitFor({ state: 'detached' });
  await seek(8);
  await view.code.keyboard.press('c');
  await expect
    .poll(async () => (await readTimeline()).instances.length)
    .toBe(5);
  const check = async () => {
    const items = (await readTimeline()).instances.filter(
      (i) => i.actionName !== 'Lineout',
    );
    for (const [name, a, b, label] of [
      ['A', 2, 6, 'Before'],
      ['Event', 1, 8],
      ['B', 6, 7, 'After'],
    ]) {
      const row = items.find((r) => r.actionName === name);
      assert.ok(
        row &&
          Math.abs(row.startTime - a) < 0.05 &&
          Math.abs(row.endTime - b) < 0.05,
        name,
      );
      assert.deepEqual(
        row.labels ?? [],
        label ? [{ name: label, group: 'Group' }] : [],
      );
    }
  };
  await check();
  await view.code.getByRole('button', { name: '編集', exact: true }).click();
  await view.code
    .getByRole('combobox', { name: '取り込んだボタンを選ぶ' })
    .click();
  await view.code.getByRole('option', { name: '1. A', exact: true }).click();
  const title = view.code.getByRole('textbox', {
    name: 'ボタン名（自由入力）',
    exact: true,
  });
  await title.fill('Revised');
  await view.code.keyboard.press('Space');
  await title.fill('Revised');
  const field = view.code.getByRole('button', { name: 'ホットキーを設定', exact: true });
  await field.click();
  await field.press('Delete');
  await field.press('Delete');
  await expect(field).toContainText('未設定');
  await field.click();
  await field.press('Shift+U');
  await expect(field).toContainText(/U/);
  await view.code.keyboard.press('Escape');
  await view.code.getByRole('button', { name: '保存', exact: true }).click();
  await expect
    .poll(async () => (await file()).layout.buttons[0].name)
    .toBe('Revised');
  assert.deepEqual(
    (await file()).layout.nativeDraft.links,
    original.layout.nativeDraft.links,
  );
  const edited = await file();
  assert.equal(edited.version, 11);
  assert.equal(edited.layout.buttons[0].workingShortcut.key, 'Shift+U');
  assert.deepEqual(edited.layout.buttons[0].nativeOrigin, original.layout.buttons[0].nativeOrigin);
  await stop();
  view = await openWindow(source);
  await ready();
  await check();
  await space();
  await stop();
  view = await openWindow(saved);
  await ready();
  await check();
  await seek(3);
  await view.code.keyboard.press('Shift+U');
  await canvas(0).locator('svg').first().waitFor();
  await seek(4);
  // The archived key must not stop the active instance at four.
  await view.code.keyboard.press('a');
  await expect(canvas(0)).toHaveAttribute('data-code-window-recording', 'true');
  await seek(5);
  await view.code.keyboard.press('b');
  await canvas(1).locator('svg').first().waitFor();
  await seek(8);
  await canvas(1).click();
  await expect
    .poll(async () => (await readTimeline()).instances.length)
    .toBe(7);
  const renamed = (await readTimeline()).instances.find(
    (r) => r.actionName === 'Revised',
  );
  assert.ok(
    renamed &&
      Math.abs(renamed.startTime - 3) < 0.05 &&
      Math.abs(renamed.endTime - 5) < 0.05,
  );
  await stop();
  // A missing graph previously fell through to standalone recording.
  const intact = await fs.readFile(saved, 'utf8');
  const broken = JSON.parse(intact);
  broken.layout.nativeDraft.links = [];
  const damaged = JSON.stringify(broken);
  await fs.writeFile(saved, damaged);
  await openWindow(saved, true);
  await stop();
  assert.equal(await fs.readFile(saved, 'utf8'), damaged);
  assert.equal((await readTimeline()).instances.length, 7);
  await fs.writeFile(saved, intact);
  view = await openWindow(source);
  await ready();
  await stop();
  // Losing the original must not silently retain guessed recording actions.
  await fs.rename(source, source + '.away');
  view = await openWindow(saved);
  await view.code.getByText(/確認できない純正リンクは停止中/).waitFor();
  await stop();
  await fs.rename(source + '.away', source);
  assert.deepEqual(await fs.readFile(source), raw);
  console.log(
    'PASS direct raw, scoped NOT, managed recovery, Space, click/key, before/after labels, lead, rename, disk, fresh process, exclusion, unchanged bytes',
  );
}
