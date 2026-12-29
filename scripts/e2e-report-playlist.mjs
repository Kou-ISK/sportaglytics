import { expect } from 'playwright/test';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { primaryModifier } from './e2e-platform.mjs';

export async function verifyReportPlaylist(desktop, main, panel, find, root) {
  const button = find.getByRole('button', {
    name: 'チェックした場面をPlaylistに追加',
  });
  const output = join(root, 'selection.stpl');
  const mocks = await desktop.evaluateHandle(({ dialog }, filePath) => {
    const { showSaveDialog, showMessageBox } = dialog;
    let count = 0;
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    dialog.showMessageBox = async (_win, options) => {
      if (!options?.buttons?.includes('参照として追加')) return { response: 1 };
      return { response: count++ === 0 ? 0 : 1 };
    };
    return () => {
      Object.assign(dialog, { showSaveDialog, showMessageBox });
      return count;
    };
  }, output);
  const focus = async (page) => {
    const win = await desktop.browserWindow(page);
    await win.evaluate((w) => w.focus());
    await win.dispose();
    await page.waitForFunction(() => document.hasFocus());
  };
  const close = async (page) => {
    const win = await desktop.browserWindow(page);
    await Promise.all([
      page.waitForEvent('close'),
      win.evaluate((w) => w.close()),
    ]);
    await win.dispose();
  };
  try {
    const count = desktop.windows().length;
    await button.click();
    await expect(find).toContainText('追加をキャンセルしました');
    assert.equal(desktop.windows().length, count);
    const [dest] = await Promise.all([
      desktop.waitForEvent('window'),
      button.press('Enter'),
    ]);
    await expect(dest.locator('[data-testid^=organizer-clip-]')).toHaveCount(2);
    await focus(dest);
    await dest.keyboard.press(primaryModifier + '+s');
    const save = dest.getByRole('dialog', { name: 'プレイリストを保存' });
    await save.getByRole('textbox').fill('Report selection');
    await save.getByRole('button', { name: /元データにリンク/ }).click();
    await save.getByRole('button', { name: '保存', exact: true }).click();
    const read = async () =>
      JSON.parse(await readFile(join(output, 'playlist.json'), 'utf8')).items;
    await expect
      .poll(() =>
        read().then(
          (rows) => rows.length,
          () => 0,
        ),
      )
      .toBe(2);
    const rows = await read();
    assert.deepEqual(
      rows.map((r) => [r.actionName, r.startTime, r.endTime, r.note]),
      [
        ['Scrum', 4, 6, 'Away'],
        ['Scrum', 4, 6, 'Second'],
      ],
    );
    assert.deepEqual(
      rows.map((r) => r.sourceInstanceNumber),
      [2, 2],
    );
    assert.deepEqual(
      rows.map((r) => JSON.parse(r.timelineItemId)),
      [
        [
          'report',
          0,
          'Away.SCTimeline',
          'st-multi:' + JSON.stringify(['Away.SCTimeline', 'second']),
        ],
        ['report', 0, 'Timeline', 'second'],
      ],
    );
    assert.match(rows[0].videoSource, /Native[.]SCVideo.*local[.]mp4$/);
    assert.equal(rows[0].videoSource2, undefined);
    assert.match(rows[1].videoSource, /Second[.]stpkg.*start1[.]mp4$/);
    assert.match(rows[1].videoSource2, /Second[.]stpkg.*test[.]mp4$/);
    assert.ok(rows[1].mediaReference && rows[1].mediaReference2);
    await close(dest);
    const [again] = await Promise.all([
      desktop.waitForEvent('window'),
      main.evaluate(
        (file) => window.electronAPI.playlist.loadPlaylistFile(file),
        output,
      ),
    ]);
    await expect(again.locator('[data-testid^=organizer-clip-]')).toHaveCount(
      2,
    );
    await expect(again.locator('video[src]').first()).toHaveAttribute(
      'src',
      /Native[.]SCVideo.*local[.]mp4/,
    );
    await close(again);
    await focus(panel);
    assert.equal(await mocks.evaluate((restore) => restore()), 2);
    console.log(
      'PASS report search to Playlist: cancel, confirm by Enter, save, reopen and native source',
    );
  } catch (error) {
    // Only the synthetic Playlist may still be dirty after a failed assertion.
    await desktop
      .evaluate(({ BrowserWindow }) => {
        for (const win of BrowserWindow.getAllWindows())
          if (new URL(win.webContents.getURL()).hash === '#/playlist')
            win.destroy();
      })
      .catch(() => {});
    throw error;
  } finally {
    await mocks.evaluate((restore) => restore());
    await mocks.dispose();
  }
}
