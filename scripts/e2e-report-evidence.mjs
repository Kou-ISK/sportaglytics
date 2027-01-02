import { exportReopenedMovie } from './e2e-report-playlist.mjs';
import { verifyParallelMovie } from './report-clock-movie.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'playwright/test';
import { primaryModifier } from './e2e-platform.mjs';

const read = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
const button = (page, name) => page.getByRole('button', { name, exact: true });
const picker = (page) =>
  page.getByRole('dialog', { name: 'Playlistに追加する場面' });
const transfer = (picker) => button(picker, 'チェックした場面をPlaylistに追加');

export async function cancelFromChart(app, page, player) {
  await button(player, 'Playlist用に選択').click();
  const panel = picker(page);
  await expect(panel.getByRole('status')).toHaveText('選択中 1 / 1件');
  await expect(
    panel.getByRole('checkbox', { name: /Game1.*North Set/ }),
  ).toBeChecked();
  await expect(transfer(panel)).toBeDisabled();
  const viewed = panel.getByRole('button', { name: /表示したアングルのみ使う（1 ·/ });
  await viewed.press('Enter');
  await expect(panel.getByRole('combobox', { name: /Game1.*の主映像/ })).toHaveValue('0');
  await expect(panel.getByRole('combobox', { name: /Game1.*の副映像/ })).toHaveValue('');
  await expect(transfer(panel)).toBeEnabled();
  await panel
    .getByRole('combobox', { name: /Game1.*の主映像/ })
    .selectOption('2');
  const original = await app.evaluateHandle(({ dialog }) => {
    const old = dialog.showMessageBox;
    dialog.showMessageBox = async () => ({ response: 0 });
    return () => {
      dialog.showMessageBox = old;
    };
  });
  try {
    const before = app.windows().length;
    await transfer(panel).click();
    await expect(panel).toContainText('追加をキャンセルしました');
    assert.equal(app.windows().length, before);
    await button(panel, '映像に戻る').press('Escape');
    await expect(panel).toHaveCount(0);
  } finally {
    await original.evaluate((fn) => fn());
    await original.dispose();
  }
}

export async function fromReadout(app, page, values, root, index = 0) {
  await page.bringToFront();
  await button(values, '抽出した場面を連続再生').press('Enter');
  const movie = page.getByRole('dialog', { name: '試合の場面を再生' });
  await button(movie, 'Playlist用に選択').press('Enter');
  const panel = picker(page);
  await expect(panel.getByRole('status')).toHaveText('選択中 1 / 2件');
  await button(panel, '全件を選択').click();
  await expect(panel.getByRole('status')).toHaveText('選択中 2 / 2件');
  await expect(transfer(panel)).toBeDisabled();
  await panel
    .getByRole('combobox', { name: /Game1.*の主映像/ })
    .selectOption('2');
  await panel
    .getByRole('combobox', { name: /Game1.*の副映像/ })
    .selectOption('1');
  const replay = await saveReportPair(app, transfer(panel), root, index ? 'Sample' : 'Readout', index);
  await page.bringToFront();
  await expect(panel).toContainText('Playlistに送信しました');
  await expect(transfer(panel)).toBeDisabled();
  await button(panel, '全件を選択').press('Enter');
  await expect(transfer(panel)).toBeDisabled();
  await expect(panel).toContainText('Playlistに送信しました');
  await button(panel, '映像に戻る').click();
  await button(movie, '閉じる').click();
  return replay;
}

export async function saveReportPair(app, send, root, name, ordinal = 0, parallel = false) {
  const start = ordinal + 1;
  const out = join(root, name + '.stpl');

  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    dialog.showMessageBox = async (_w, opts) => ({
      response: opts?.buttons?.indexOf('参照として追加') ?? -1,
    });
  }, out);
  const [playlist] = await Promise.all([
    app.waitForEvent('window'),
    send.press('Enter'),
  ]);
  await expect(playlist.getByTestId(/^organizer-clip-/)).toHaveCount(2);
  await (await app.browserWindow(playlist)).evaluate((w) => w.focus());
  await playlist.waitForFunction(() => document.hasFocus());
  await playlist.keyboard.press(primaryModifier + '+s');
  const dialog = playlist.getByRole('dialog', { name: 'プレイリストを保存' });
  await dialog.getByRole('textbox').fill(name);
  await dialog.getByRole('button', { name: /元データにリンク/ }).click();
  await button(dialog, '保存').click();
  const load = async () => (await read(join(out, 'playlist.json'))).items;
  await expect
    .poll(() =>
      load().then(
        (items) => items.length,
        () => 0,
      ),
    )
    .toBe(2);
  const items = await load();
  assert.equal(new Set(items.map((i) => i.id)).size, 2);
  assert.equal(new Set(items.map((i) => i.mediaReference.packageId)).size, 2);
  for (const [index, item] of items.entries()) {
    assert.equal(JSON.parse(item.timelineItemId).at(-1), 'same' + ordinal);
    assert.deepEqual([item.startTime, item.endTime], [start, start + 0.75]);
    assert.match(
      item.videoSource,
      new RegExp(
        'Game' +
          index +
          '[.]stpkg.*' +
          (index && !parallel ? 'close' : 'synthetic') +
          '[.]mp4',
      ),
    );
    assert.match(
      item.videoSource2,
      new RegExp('Game' + index + '[.]stpkg.*other.mp4'),
    );
  }
  const win = await app.browserWindow(playlist);
  await Promise.all([
    playlist.waitForEvent('close'),
    win.evaluate((w) => w.close()),
  ]);
  await win.dispose();
  return async (desktop, main) => {
    const [again] = await Promise.all([
      desktop.waitForEvent('window'),
      main.evaluate(
        (file) => window.electronAPI.playlist.loadPlaylistFile(file),
        out,
      ),
    ]);
    const clips = again.getByTestId(/^organizer-clip-/);
    await expect(clips).toHaveCount(2);
    for (const i of [0, 1]) {
      await clips.nth(i).dblclick();
      await expect(again.locator('video[src]').first()).toHaveAttribute(
        'src',
        new RegExp(
          'Game' + i + '[.]stpkg.*' + (i && !parallel ? 'close' : 'synthetic') + '[.]mp4',
        ),
      );
      await again.waitForFunction(
        (begin) => {
          const video = document.querySelector('video[src]');
          return (
            video &&
            !video.paused &&
            !video.seeking &&
            video.currentTime > begin + 0.02 &&
            video.currentTime < begin + 0.75
          );
        },
        start,
        { timeout: 5000 },
      );
    }
    if(parallel) {
      assert.equal(items[1].parallelViews.count,3);
      await button(again,'3映像を同期再生').click();
      const group=again.getByRole('dialog',{name:/全視点の同期再生/});
      const views=group.locator('video');
      await expect(views).toHaveCount(3);
      for(const [index,file] of ['synthetic','other','close'].entries()){
        await expect(views.nth(index)).toHaveAttribute('src',new RegExp('Game1[.]stpkg.*'+file+'[.]mp4'));
      }
      await button(group,'再生').click();
      await again.waitForFunction(begin=>{
        const list=Array.from(document.querySelectorAll('[role="dialog"] video'));
        return list.length===3 && list.every((v,i)=>!v.paused&&!v.seeking&&v.currentTime>begin+0.02 &&
          Math.abs(v.currentTime-list[0].currentTime-(i===2?0.25:0))<0.12);
      },start,{timeout:5000});
      await expect(button(group,'再生')).toBeEnabled();
      await expect(group).toContainText('1.750 秒');
      await button(group,'閉じる').click();
      await expect(group).toBeHidden();
      await again.keyboard.press(primaryModifier + '+e');
      const output=again.getByRole('dialog',{name:'プレイリストのMP4書き出し'});
      await expect(output).toContainText('同期比較の3本目以降は書き出されません');
      await expect(button(output,'全アングル')).toHaveCount(0);
      await button(output,'主・副を別々に出力').click();
      await expect(output).toContainText('同期比較の全視点を順に結合');
      await button(output,'各クリップの既定アングル').click();
      await again.keyboard.press('Escape');
      await expect(output).toBeHidden();
      await exportReopenedMovie(desktop, again, root, 'ThreeViews', verifyParallelMovie, async dialog => {
        await dialog.getByRole('radio',{name:/選択中のアイテム .*1 件/}).check();
        await button(dialog,'同期比較の全視点を順に結合').click();
        await expect(button(dialog,'同期比較の全視点を順に結合')).toHaveAttribute('aria-pressed','true');
        await expect(dialog).not.toContainText('3本目以降は書き出されません');
      });
      console.log('PASS cold parallel selection: three views, ordered RGB and third source offset in one MP4');
    }
    assert.deepEqual(await load(), items);
    const replay = await desktop.browserWindow(again);
    await Promise.all([
      again.waitForEvent('close'),
      replay.evaluate((w) => w.close()),
    ]);
    await replay.dispose();
  };
}
