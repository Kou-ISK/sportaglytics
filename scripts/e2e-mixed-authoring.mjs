import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'playwright/test';
import { primaryModifier } from './e2e-platform.mjs';
import { openArchivedFields } from './e2e-native-recording-fields.mjs';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

// Use the normal imported editor, not a preassembled working graph.
export async function authorMixed({ desktop, root, openFile, until }) {
  const { page, layout, unchanged } = await openArchivedFields({
    desktop,
    root,
    openFile,
    name: 'Local controls',
    fixture: 'authoring',
  });
  assert.ok(layout.nativeDraft.links.length);
  const copy = join(root, 'Local working.stcw');
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).click();
  await focusShortcutWindow(desktop, page, until);
  await click('編集');
  const controls = page.locator('[data-code-window-button]');
  const count = layout.buttons.length;
  const button = (i) => controls.nth(count + i);
  const dialog = page.getByRole('dialog');
  const add = async (name, value) => {
    await click(value ? 'ラベルボタンを追加' : 'アクションボタンを追加');
    await dialog.getByLabel(value ? 'グループ名' : 'アクション名').fill(name);
    if (value) await dialog.getByLabel('ラベル値').fill(value);
    await dialog.getByRole('button', { name: '追加', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
  };
  await add('Local phase');
  await add('Local event');
  await add('Local rest');
  await add('Opening', 'New');
  await add('Result', 'Won');
  await add('Local follow');
  await expect(controls).toHaveCount(count + 6);
  const paths = page.locator('svg g line[stroke="transparent"]');
  const rawPaths = await paths.count();
  const drag = async (i, j, alt = false) => {
    await button(i).hover();
    await page.keyboard.down('Control');
    if (alt) await page.keyboard.down('Alt');
    await page.mouse.down();
    await button(j).hover();
    await page.mouse.up();
    if (alt) await page.keyboard.up('Alt');
    await page.keyboard.up('Control');
  };
  await drag(0, 1, true);
  await expect(paths).toHaveCount(rawPaths + 1);
  await drag(0, 2);
  await expect(paths).toHaveCount(rawPaths + 2);
  await page.keyboard.press(primaryModifier + '+z');
  await expect(paths).toHaveCount(rawPaths + 1);
  await page.keyboard.press(primaryModifier + '+Shift+z');
  await expect(paths).toHaveCount(rawPaths + 2);
  await drag(4, 1);
  await expect(paths).toHaveCount(rawPaths + 3);
  const inspector = page.getByRole('dialog', { name: 'ボタン Inspector' });
  const expand = () =>
    inspector.locator('summary').filter({ hasText: 'リンク設定' }).click();
  const select = async (name, choice) => {
    const control = inspector.getByRole('combobox', { name });
    await control.click();
    const menu = page.getByRole('listbox', { includeHidden: true });
    await menu.getByRole('option', { name: choice, exact: true }).click();
    await menu.waitFor({ state: 'detached' });
    await expect(control).toHaveText(choice);
  };
  const close = async () => {
    await until(
      () =>
        inspector.evaluate(
          (el) => el.contains(document.activeElement) && document.hasFocus(),
        ),
      'Inspector owns keyboard',
    );
    await page.keyboard.press('Escape');
    await inspector.waitFor({ state: 'detached' });
  };
  await button(1).dblclick();
  await expand();
  await select(/^リンク先コード/, count + 4 + ' 番・Opening / New');
  await select(/^追加する動作/, '開始する区間にラベルを付ける');
  await inspector.getByRole('button', { name: '追加', exact: true }).click();
  await expect(paths).toHaveCount(rawPaths + 4);
  await close();
  for (const [i, key] of [
    [0, 'j'],
    [4, 'k'],
  ]) {
    await button(i).dblclick();
    await inspector.getByRole('button', { name: 'ホットキーを設定' }).click();
    await page.keyboard.press(key);
    if (i === 4) {
      await expand();
      await select(new RegExp('^動作・' + (count + 2) + ' 番'), '付与して停止');
      await select(/^付与先コード/, count + 6 + ' 番・Local follow');
      await select(/^追加する動作/, '付与後に起動');
      await inspector
        .getByRole('button', { name: '追加', exact: true })
        .click();
      await expect(paths).toHaveCount(rawPaths + 5);
    }
    await close();
  }
  await desktop.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, copy);
  await click('別名保存');
  await until(
    () =>
      access(copy).then(
        () => true,
        () => false,
      ),
    'saved mixed STCW',
  );
  const bytes = await readFile(copy);
  const { layout: saved } = JSON.parse(bytes.toString());
  assert.deepEqual(saved.nativeDraft, layout.nativeDraft);
  assert.deepEqual(saved.buttons.slice(0, count), layout.buttons);
  assert.equal(saved.buttonLinks.length, 5);
  const local = saved.buttons.slice(count);
  assert.ok(local[0].hotkey && local[4].hotkey);
  await unchanged();
  await page.close();
  return { copy, local, unchanged, bytes };
}

export async function linkedPosition(page) {
  const value = await page
    .locator('[data-linked-seek]')
    .getAttribute('data-linked-seek', { timeout: 5000 });
  assert.match(value, /^\d+$/);
  return Number(value);
}

export async function resumeMixed(
  { desktop, openFile, main, timeline, until, disk },
  { copy, local, unchanged, bytes },
) {
  const page = await openFile(copy);
  await focusShortcutWindow(desktop, page, until);
  await page.getByRole('button', { name: 'コード', exact: true }).click();
  const control = (i) =>
    page.locator('[data-code-window-button="' + local[i].id + '"]');
  const video = main.locator('#video_0_html5_api');
  const seek = async (t) => {
    const previous = await linkedPosition(page);
    await timeline.evaluate(
      (time) =>
        window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time }),
      t,
    );
    await until(
      () =>
        video.evaluate(
          (v, time) =>
            v.paused && !v.seeking && Math.abs(v.currentTime - time) < 0.03,
          t,
        ),
      'mixed paused clock',
    );
    // A paused video frame does not establish that the detached writer
    // has received the new position. Require both before the single press.
    await expect.poll(() => linkedPosition(page)).toBeGreaterThan(previous);
  };
  const active = (i) =>
    expect(control(i)).toHaveAttribute('data-code-window-recording', 'true');
  const before = (await disk()).instances;
  await seek(0.5);
  await control(0).click();
  await active(0);
  await active(1);
  await page
    .getByRole('button', { name: '記録中のコードをすべて取り消す' })
    .click();
  await expect(control(0)).not.toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  await expect(control(1)).not.toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  assert.deepEqual((await disk()).instances, before);
  await control(4).click();
  await expect(control(5)).not.toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  await seek(1);
  await control(2).click();
  await active(2);
  await seek(2);
  await page.keyboard.press('j');
  await active(0);
  await active(1);
  await seek(4);
  await control(4).click();
  await expect(control(1)).not.toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  await active(0);
  await active(5);
  await seek(4.5);
  await control(5).click();
  await expect(control(5)).not.toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  await seek(5);
  await control(2).click();
  await active(2);
  await seek(6);
  await control(0).click();
  await active(0);
  await active(1);
  await seek(8);
  await page.keyboard.press('k');
  await expect(control(1)).not.toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  await active(5);
  await seek(8.5);
  await control(5).click();
  await expect(control(5)).not.toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  await seek(9);
  await page.keyboard.press('j');
  await until(
    async () => (await disk()).instances.length === before.length + 8,
    'eight local intervals',
  );
  const all = (await disk()).instances;
  assert.deepEqual(
    all.filter((b) => before.some((a) => a.id === b.id)),
    before,
  );
  const added = all
    .filter((b) => !before.some((a) => a.id === b.id))
    .sort((a, b) => a.endTime - b.endTime);
  assert.deepEqual(
    added.map((i) => [i.actionName, i.startTime, i.endTime]),
    [
      ['Local rest', 1, 2],
      ['Local event', 2, 4],
      ['Local follow', 4, 4.5],
      ['Local phase', 2, 5],
      ['Local rest', 5, 6],
      ['Local event', 6, 8],
      ['Local follow', 8, 8.5],
      ['Local phase', 6, 9],
    ],
  );
  for (const item of added)
    assert.deepEqual(
      item.labels ?? [],
      item.actionName === 'Local event'
        ? [
            { group: 'Opening', name: 'New' },
            { group: 'Result', name: 'Won' },
          ]
        : [],
    );
  await page.close();
  await unchanged();
  assert.deepEqual(await readFile(copy), bytes);
  console.log(
    'PASS mixed archive: editor undo, cold STCW, pointer/keys, scoped labels and exclusive intervals',
  );
}
