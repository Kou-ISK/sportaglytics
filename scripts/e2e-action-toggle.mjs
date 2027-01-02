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
  passive = false,
}) {
  const row = passive ? 'Observed' : 'Session';
  const source = join(root, row + '.stcw');
  const file = join(root, passive ? 'Automatic.stcw' : 'Periods.stcw');
  const base = { x: 20, width: 180, height: 40 };
  const original = JSON.stringify({
    version: passive ? 8 : 3,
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
          name: row,
          ...(passive ? { scriptIdentifier: 'Session' } : {}),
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
        ...(passive
          ? [
              {
                ...base,
                y: 185,
                type: 'inactive',
                id: 'observer',
                name: 'Automatic',
                scriptSource:
                  '$v="Running"\nIF (BUTTON #"Gate" STATE = 1 AND BUTTON #"Session" STATE = 1, ADD LABEL "Mode":$v WITH ID "automatic")',
              },
            ]
          : []),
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
      .toBe(passive ? 8 : 6);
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
    await page.keyboard.press('u');
    await state(true);
    await gate.click();
    await state(false);
    await seek(4);
    await button('row').click();
    await expect
      .poll(async () => (await disk()).instances.length)
      .toBe(saved.instances.length + 1);
    const rows = (await disk()).instances;
    assert.deepEqual(
      rows.filter((r) => r.actionName !== row),
      saved.instances,
    );
    const item = rows.find((r) => r.actionName === row);
    assert.deepEqual(item.labels, [
      { group: 'Phase', name: 'First period' },
      ...(passive ? [{ group: 'Mode', name: 'Running' }] : []),
    ]);
    assert.ok(
      Math.abs(item.startTime - 2) < 0.05 && Math.abs(item.endTime - 4) < 0.05,
    );
    console.log(
      'PASS Action Toggle: cold off, composed events ignored, panel/timeline, ' +
        row +
        ' 2..4 with First period',
    );
  }
  await page.close();
  assert.equal(await readFile(file, 'utf8'), before);
  assert.equal(await readFile(source, 'utf8'), original);
}

// Independent local documents, created once and opened through the menu
// in both processes. Nothing about this pair classifies a raw archive.
export async function checkSwitchPair({
  desktop,
  root,
  openFile,
  until,
  disk,
  timeline,
  cold = false,
}) {
  const writer = join(root, 'Switches.stcw'),
    reader = join(root, 'Labels.stcw');
  const base = { x: 10, y: 10, width: 140, height: 40 };
  const toggles = ['Alpha', 'Beta', 'Gamma'].map((name, i) => ({
    ...base,
    y: 10 + i * 55,
    id: name,
    type: 'toggle',
    name,
    hotkey: ['u', 'g', 'b'][i],
  }));
  const layout = {
    id: 'switches',
    name: 'Switches',
    canvasWidth: 400,
    canvasHeight: 240,
  };
  const a = JSON.stringify({
    version: 6,
    layout: {
      ...layout,
      buttons: [
        ...toggles,
        {
          ...base,
          x: 180,
          id: 'record',
          name: 'Phase test',
          type: 'action',
          hotkey: 'k',
        },
      ],
      buttonLinks: toggles.map(({ id }, i) => ({
        id: 'pair' + i,
        type: 'exclusive',
        fromButtonId: id,
        toButtonId: toggles[(i + 1) % 3].id,
      })),
    },
  });
  const b = JSON.stringify({
    version: 3,
    layout: {
      ...layout,
      id: 'labels',
      name: 'Labels',
      buttons: [
        {
          ...base,
          id: 'stamp',
          name: 'Stage',
          type: 'label',
          hotkey: 'g',
          labelValue: 'Unused',
          scriptSource:
            'IF (BUTTON "Beta" STATE IN WINDOW "Switches" = 1, RENAME "Middle")',
        },
      ],
    },
  });
  if (!cold) {
    await writeFile(writer, a);
    await writeFile(reader, b);
  }
  const before = await disk();
  const page = await openFile(writer);
  await page.getByRole('button', { name: 'コード', exact: true }).click();
  const button = (id) => page.locator('[data-code-window-button="' + id + '"]');
  const check = async (active) => {
    for (const { id } of toggles)
      await expect(button(id)).toContainText(
        (active === id ? '● ' : '○ ') + id,
      );
  };
  await check(null);
  await desktop.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [filePath],
    });
  }, reader);
  const opened = desktop.waitForEvent('window', { timeout: 15000 });
  await page.getByRole('button', { name: '連動ラベルを開く' }).click();
  const linked = await opened;
  const stamp = linked.locator('[data-code-window-button="stamp"]');
  await expect(stamp).toBeVisible();
  await button('Alpha').click();
  await check('Alpha');
  await focusShortcutWindow(desktop, timeline, until);
  await timeline.keyboard.press('g');
  await check('Beta');
  await expect(stamp).toContainText('Middle');
  await button('Gamma').click();
  await check('Gamma');
  await expect(stamp).not.toContainText('Middle');
  if (cold) {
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
        'seek for linked switch',
      );
    };
    await seek(5);
    await button('record').click();
    await expect(button('record')).toHaveAttribute(
      'data-code-window-recording',
      'true',
    );
    await button('Beta').click();
    await check('Beta');
    await expect(stamp).toContainText('Middle');
    await focusShortcutWindow(desktop, linked, until);
    await linked.keyboard.press('g');
    await check('Beta');
    await seek(7);
    await button('record').click();
    await expect
      .poll(async () => (await disk()).instances.length)
      .toBe(before.instances.length + 1);
    const rows = (await disk()).instances;
    assert.deepEqual(
      rows.filter((r) => r.actionName !== 'Phase test'),
      before.instances,
    );
    const result = rows.find((r) => r.actionName === 'Phase test');
    assert.deepEqual(result.labels, [{ group: 'Stage', name: 'Middle' }]);
    assert.ok(
      Math.abs(result.startTime - 5) < 0.05 &&
        Math.abs(result.endTime - 7) < 0.05,
    );
  } else assert.deepEqual(await disk(), before);
  await linked.close();
  await page.close();
  assert.equal(await readFile(writer, 'utf8'), a);
  assert.equal(await readFile(reader, 'utf8'), b);
  console.log(
    'PASS exclusive Toggle and linked label',
    cold ? 'cold off, keyboard label 5..7' : 'initial, no write',
  );
}
