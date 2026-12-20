import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

export async function checkToggle({
  desktop,
  root,
  openFile,
  disk,
  saved,
  until,
  timeline,
  cold = false,
}) {
  const source = join(root, 'Session.stcw');
  const file = join(root, 'Periods.stcw');
  const base = { x: 20, width: 180, height: 40 };
  const original = JSON.stringify({
    version: 3,
    layout: {
      id: 'periods',
      name: 'Periods',
      canvasWidth: 400,
      canvasHeight: 250,
      buttons: [
        {
          ...base,
          y: 10,
          id: 'gate',
          type: 'action',
          name: 'Period',
          scriptIdentifier: 'Gate',
          hotkey: 'u',
        },
        {
          ...base,
          y: 70,
          id: 'row',
          type: 'action',
          name: 'Session',
          hotkey: 'k',
        },
        {
          ...base,
          y: 130,
          id: 'tag',
          type: 'label',
          name: 'Phase',
          hotkey: 'g',
          labelValue: 'Stale',
          scriptSource:
            'IF (BUTTON #"Gate" STATE = 1, RENAME "First period", RENAME "Second period")',
        },
      ],
    },
  });
  if (!cold) await writeFile(source, original);
  const page = await openFile(cold ? file : source);
  const button = (id) => page.locator('[data-code-window-button="' + id + '"]');
  const gate = button('gate');
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).click();
  if (!cold) {
    await click('編集');
    await gate.dblclick();
    await page
      .getByRole('dialog')
      .getByRole('combobox')
      .filter({ hasText: 'アクション' })
      .first()
      .click();
    await page.getByRole('option', { name: /Action Toggle/ }).click();
    await page.keyboard.press('Escape');
    await desktop.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    }, file);
    await click('別名保存');
    await expect
      .poll(
        async () =>
          JSON.parse(await readFile(file, 'utf8').catch(() => '{}')).version,
      )
      .toBe(6);
  }
  const before = await readFile(file, 'utf8');
  await click('コード');
  const state = async (on) => {
    await expect(gate).toContainText(on ? '●' : '○');
    await expect(gate).not.toHaveAttribute(
      'data-code-window-recording',
      'true',
    );
    await expect(button('tag')).toContainText(
      on ? 'First period' : 'Second period',
    );
  };
  await state(false);
  if (!cold) {
    await gate.click();
    await state(true);
    await expect.poll(disk).toEqual(saved);
  } else {
    const video = (await desktop.firstWindow()).locator('#video_0_html5_api');
    const seek = async (time) => {
      await timeline.evaluate(
        (t) =>
          window.electronAPI.timelineWindow.sendCommand({
            type: 'seek',
            time: t,
          }),
        time,
      );
      await until(
        () =>
          video.evaluate(
            (v, t) =>
              v.paused && !v.seeking && Math.abs(v.currentTime - t) < 0.04,
            time,
          ),
        'Session paused at ' + time,
      );
    };
    await seek(2);
    const focus = (target) => focusShortcutWindow(desktop, target, until);
    await focus(page);
    await page.evaluate(() => {
      for (const [key, code] of [
        ['u', 'KeyU'],
        [' ', 'Space'],
        ['k', 'KeyK'],
      ])
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key,
            code,
            isComposing: true,
            bubbles: true,
            cancelable: true,
          }),
        );
    });
    await state(false);
    await expect(button('row')).not.toHaveAttribute(
      'data-code-window-recording',
      'true',
    );
    expect(await video.evaluate((v) => v.paused)).toBe(true);
    await page.keyboard.press('u');
    await state(true);
    await gate.click();
    await state(false);
    await focus(timeline);
    await timeline.keyboard.press('u');
    await state(true);
    await button('row').click();
    await expect(button('row')).toHaveAttribute(
      'data-code-window-recording',
      'true',
    );
    await focus(page);
    await page.keyboard.press('g');
    await page.keyboard.press('u');
    await state(false);
    await seek(4);
    await button('row').click();
    await expect
      .poll(async () => (await disk()).instances.length)
      .toBe(saved.instances.length + 1);
    const rows = (await disk()).instances;
    assert.deepEqual(
      rows.filter((r) => r.actionName !== 'Session'),
      saved.instances,
    );
    const item = rows.find((r) => r.actionName === 'Session');
    assert.deepEqual(item.labels, [{ group: 'Phase', name: 'First period' }]);
    assert.ok(
      Math.abs(item.startTime - 2) < 0.05 && Math.abs(item.endTime - 4) < 0.05,
    );
    console.log(
      'PASS Action Toggle: cold off, composed events ignored, panel/timeline, Session 2..4 with First period',
    );
  }
  await page.close();
  assert.equal(await readFile(file, 'utf8'), before);
  assert.equal(await readFile(source, 'utf8'), original);
}
