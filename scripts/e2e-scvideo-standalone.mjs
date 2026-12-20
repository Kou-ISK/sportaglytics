// Continue the synthetic muted-pair acceptance from the operator's Timeline.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { expect } from 'playwright/test';
import {
  getElectronLaunchOptions,
  observeElectronErrors,
} from './e2e-electron-launch.mjs';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { primaryModifier } from './e2e-platform.mjs';
import { verifyExportTones } from './e2e-scvideo-muted-angles.mjs';

const until = (ready) => expect.poll(ready, { timeout: 15000 }).toBe(true);
const read = async (file) =>
  JSON.parse(await fs.readFile(path.join(file, 'playlist.json'), 'utf8'));

function checkPart(ffmpeg, ffprobe, file, expected, audio) {
  const { streams } = JSON.parse(
    execFileSync(ffprobe, [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type',
      '-of',
      'json',
      file,
    ]),
  );
  assert.equal(streams.filter((s) => s.codec_type === 'audio').length, audio);
  const samples = execFileSync(ffmpeg, [
    '-v',
    'error',
    '-i',
    file,
    '-vf',
    'fps=10,format=rgb24,crop=1:1:40:44',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgb24',
    'pipe:1',
  ]);
  for (const [tick, r, g, b] of expected) {
    const pixel = samples.subarray(tick * 3, tick * 3 + 3);
    assert.ok(
      [r, g, b].every((value, index) => Math.abs(pixel[index] - value) < 14),
      'embedded pixel ' + tick + ' ' + [...pixel],
    );
  }
}

export async function saveStandalone({ app, root, second, ffmpeg, ffprobe }) {
  const reference = path.join(root, 'reference.stpl');
  const file = path.join(root, 'portable.stpl');
  await fs.mkdir(reference);
  await fs.writeFile(
    path.join(reference, 'playlist.json'),
    JSON.stringify({
      id: 'ref',
      name: 'Source Review',
      type: 'reference',
      createdAt: 1,
      updatedAt: 1,
      schemaVersion: 2,
      rows: [],
      items: [],
    }),
  );
  await app.evaluate(({ dialog }, target) => {
    globalThis.standaloneResult = null;
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: target });
    dialog.showMessageBox = async (...args) => {
      const options = args.at(-1);
      if (options.title === '保存完了' || options.type === 'error')
        globalThis.standaloneResult =
          options.type === 'error' ? String(options.detail).slice(-350) : 'ok';
      return { response: 0 };
    };
  }, file);
  await second.page.evaluate(
    (dir) => window.electronAPI.playlist.loadPlaylistFile(dir),
    reference,
  );
  const find = () => app.windows().find((p) => p.url().endsWith('#/playlist'));
  await until(() => Boolean(find()));
  const page = find();
  await page.getByTestId('playlist-organizer').waitFor();
  await focusShortcutWindow(app, second.timeline, until);
  await second.item.click();
  await second.item.click({ button: 'right' });
  await second.timeline
    .getByRole('menuitem', { name: /プレイリストに追加/ })
    .click();
  const clip = page.getByTestId(/^organizer-clip-/);
  await expect(clip).toHaveCount(1);
  await focusShortcutWindow(app, page, until);
  await clip.click();
  await page.keyboard.press(primaryModifier + '+s');
  await expect
    .poll(async () => (await read(reference)).items[0]?.timelineItemId, {
      timeout: 15000,
    })
    .toBe('cross');
  const before = await read(reference);
  const scene = before.items[0];
  assert.deepEqual(
    [scene.startTime, scene.endTime, scene.note],
    [4.5, 9.25, 'checked'],
  );
  assert.ok(
    scene.mediaReference?.packageId &&
      scene.mediaReference.packageId === scene.mediaReference2?.packageId,
  );
  console.log(
    'PASS SCVideo Timeline to reference Playlist: both angle identities and source interval',
  );
  await app.evaluate(() => {
    globalThis.standaloneResult = null;
  });
  await page.getByRole('button', { name: 'その他の操作', exact: true }).click();
  await page.getByRole('menuitem', { name: /名前を付けて保存/ }).click();
  const dialog = page.getByRole('dialog', { name: 'プレイリストを保存' });
  await dialog.getByRole('button', { name: /スタンドアロン/ }).click();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect
    .poll(() => app.evaluate(() => globalThis.standaloneResult), {
      timeout: 60000,
    })
    .not.toBeNull();
  assert.equal(await app.evaluate(() => globalThis.standaloneResult), 'ok');
  assert.deepEqual(await read(reference), before);
  const saved = await read(file);
  assert.equal(saved.type, 'embedded');
  assert.equal(saved.items.length, 1);
  assert.ok(!JSON.stringify(saved).includes('.stpkg'));
  const item = saved.items[0];
  for (const key of [
    'id',
    'timelineItemId',
    'sourceInstanceNumber',
    'actionName',
    'note',
    'labels',
    'rowId',
    'presentationOrder',
  ])
    assert.deepEqual(item[key], scene[key], key);
  assert.deepEqual([item.startTime, item.endTime], [0, 4.75]);
  for (const member of [item.videoSource, item.videoSource2])
    assert.match(member, /^\.\/videos\//);
  const first = path.join(file, item.videoSource);
  checkPart(
    ffmpeg,
    ffprobe,
    first,
    [
      [4, 255, 0, 0],
      [20, 0, 0, 255],
      [40, 0, 0, 255],
    ],
    1,
  );
  checkPart(
    ffmpeg,
    ffprobe,
    path.join(file, item.videoSource2),
    [
      [4, 0, 128, 0],
      [23, 0, 128, 0],
      [29, 0, 0, 0],
      [38, 255, 255, 0],
    ],
    0,
  );
  verifyExportTones(ffmpeg, first, [0.5, 2.8, 4]);
  console.log(
    'PASS SCVideo reference to standalone: rebased 0..4.75, both cuts, silent black gap, original reference intact',
  );
  return file;
}

export async function openStandalone(root, file, working) {
  // Only move the disposable test package, after the previous process has exited.
  await fs.rename(working, path.join(root, 'detached-source'));
  const app = await electron.launch(
    getElectronLaunchOptions(path.join(root, 'portable-profile')),
  );
  observeElectronErrors(app);
  try {
    const page = await app.firstWindow();
    await page.waitForURL((url) => url.href !== 'about:blank', {
      waitUntil: 'domcontentloaded',
    });
    await page.evaluate(() =>
      localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
    );
    await page.reload();
    await page.getByText('新しいパッケージを作成', { exact: true }).waitFor();
    const pending = app.waitForEvent('window');
    await app.evaluate(({ Menu, BrowserWindow, dialog }, file) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [file],
      });
      const menu =
        Menu.getApplicationMenu().getMenuItemById('open-playlist-file');
      menu.click(
        menu,
        BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0],
      );
    }, file);
    const playlist = await pending;
    const [item] = (await read(file)).items;
    await playlist.getByRole('button', { name: 'Sorter', exact: true }).click();
    const row = playlist.getByTestId('sorter-row-' + item.id);
    await expect(row).toContainText('checked');
    await row.getByRole('cell').nth(1).dblclick();
    await playlist.waitForFunction(
      (name) =>
        [...document.querySelectorAll('video')].some(
          (video) =>
            video.currentSrc.endsWith(name) &&
            !video.paused &&
            video.currentTime > 3.6,
        ),
      path.basename(item.videoSource),
      { timeout: 20000 },
    );
    console.log(
      'PASS cold file menu standalone playback past both cuts without source package',
    );
  } finally {
    await app.close();
  }
}
