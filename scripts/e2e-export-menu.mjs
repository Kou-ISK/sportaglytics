import { finishFirstRun } from './e2e-document-lifecycle.mjs';
import { generateVideoInput } from './macos/release-video-input.mjs';
import { exerciseFractionalClipExport } from './e2e-fractional-clip-export.mjs';
import { verifyOrganizerOverlayPixels } from './e2e-organizer-overlay-pixels.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { fixtureH264Encoder } from './e2e-platform.mjs';
import { ffmpegPath, ffprobePath } from './media-tool-paths.mjs';
import { exercisePlaylistSorter } from './e2e-playlist-sorter.mjs';

const dir = await fs.mkdtemp(
  path.join(os.tmpdir(), 'sportaglytics-export-menu-'),
);
const packagePath = path.join(dir, 'menu-test.stpkg');
const output = path.join(dir, 'output');
await fs.mkdir(output);
await fs.mkdir(path.join(packagePath, '.metadata'), { recursive: true });
await fs.mkdir(path.join(packagePath, 'videos'));
generateVideoInput(ffmpegPath, [
  '-v',
  'error',
  '-f',
  'lavfi',
  '-i',
  'color=c=blue:s=320x180:r=25:d=4',
  '-c:v',
  fixtureH264Encoder,
  '-pix_fmt',
  'yuv420p',
  path.join(packagePath, 'videos/video.mp4'),
]);
await fs.writeFile(
  path.join(packagePath, '.metadata/config.json'),
  JSON.stringify({
    packageFormatVersion: 1,
    team1Name: 'Red',
    team2Name: 'Blue',
    primaryAngleId: 'angle-1',
    angles: [
      {
        id: 'angle-1',
        name: 'Angle 1',
        sourceKind: 'local',
        relativePath: 'videos/video.mp4',
        clips: [
          {
            id: 'clip-1',
            sourceKind: 'local',
            relativePath: 'videos/video.mp4',
            gapBeforeSeconds: 0,
            timelineStartSeconds: 0,
            durationSeconds: 4,
          },
        ],
      },
    ],
  }),
);
await fs.writeFile(
  path.join(packagePath, 'timeline.json'),
  JSON.stringify({
    version: 2,
    rows: [{ id: 'attack', name: 'Attack', color: '#ff5500' }],
    instances: [
      {
        id: 'one',
        actionName: 'Attack',
        startTime: 0.5,
        endTime: 2.5,
        memo: '',
      },
    ],
  }),
);
const app = await electron.launch(
  getElectronLaunchOptions(path.join(dir, 'profile')),
);

const clickExportMenu = (page) => clickVideoExport(app, page);
async function clickVideoExport(app, page) {
  const handle = await app.browserWindow(page);
  const id = await handle.evaluate((window) => window.id);
  await handle.dispose();
  // Only fixed outcomes cross the process boundary. Never retry a menu action.
  const result = await app.evaluate(({ Menu, BrowserWindow }, windowId) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById('export-video-clips');
    if (!item) return 'missing';
    if (item.label !== '映像クリップ（オーバーレイ付き）') return 'label';
    if (!item.enabled || !item.visible) return 'unavailable';
    const owner = BrowserWindow.fromId(windowId);
    if (!owner || owner.isDestroyed() || owner.webContents.isDestroyed()) return 'owner';
    try { owner.focus(); } catch { return 'focus'; }
    try { item.click(undefined, owner); } catch { return 'click'; }
    return 'sent';
  }, id);
  assert.notEqual(result, 'missing');
  assert.notEqual(result, 'label');
  assert.notEqual(result, 'unavailable');
  assert.notEqual(result, 'owner');
  assert.notEqual(result, 'focus');
  assert.equal(result, 'sent');
}
const exportDialog = (page) =>
  page.getByRole('dialog').filter({ hasText: 'クリップ書き出し' });

try {
  const main = await app.firstWindow();
  // No settings wait, reload or storage seed may hide a missing first menu.
  assert.ok(await app.evaluate(({ Menu }) =>
    Boolean(Menu.getApplicationMenu()?.getMenuItemById('export-video-clips')),
  ));
  await finishFirstRun(main);
  await app.evaluate(({ dialog }) => {
    globalThis.__exportMenuNotices = [];
    dialog.showMessageBox = async (...args) => {
      globalThis.__exportMenuNotices.push(args.at(-1).message);
      return { response: 0, checkboxChecked: false };
    };
  });
  await main.getByText('新しいパッケージを作成', { exact: true }).waitFor();
  await clickExportMenu(main);
  assert.deepEqual(await app.evaluate(() => globalThis.__exportMenuNotices), [
    '書き出すパッケージまたはプレイリストを開いてください。',
  ]);
  const timelinePromise = app.waitForEvent('window');
  await app.evaluate(({ BrowserWindow }, pkg) => {
    BrowserWindow.getAllWindows()[0].webContents.send(
      'open-package-directory',
      pkg,
    );
  }, packagePath);
  let timeline = await timelinePromise;
  await timeline
    .getByRole('button', { name: 'Attack 行', exact: true })
    .waitFor({ timeout: 30000 });
  await main.locator('#video_0_html5_api').waitFor();

  await clickExportMenu(main);
  await exportDialog(timeline).waitFor({ timeout: 5000 });
  assert.equal(await exportDialog(main).count(), 0);
  await exportDialog(timeline)
    .getByRole('button', { name: 'キャンセル', exact: true })
    .click();
  console.log('Video window menu routes to Timeline export');

  // Reopening must wait for the new renderer's data and export subscription.
  const closed = timeline.waitForEvent('close');
  // Internal teardown keeps the playback owner open; native user close now closes the pair.
  await main.evaluate(() => window.electronAPI.timelineWindow.closeWindow());
  await closed;
  const reopened = app.waitForEvent('window');
  await clickExportMenu(main);
  timeline = await reopened;
  await exportDialog(timeline).waitFor({ timeout: 15000 });
  await exportDialog(timeline)
    .getByRole('button', { name: 'キャンセル', exact: true })
    .click();
  // Consumed requests must not reopen a dialog on a later ordinary window open.
  const closedAgain = timeline.waitForEvent('close');
  // Internal teardown keeps the playback owner open; native user close now closes the pair.
  await main.evaluate(() => window.electronAPI.timelineWindow.closeWindow());
  await closedAgain;
  const ordinaryOpen = app.waitForEvent('window');
  await main.evaluate(() => window.electronAPI.timelineWindow.openWindow());
  timeline = await ordinaryOpen;
  await timeline
    .getByRole('button', { name: 'Attack 行', exact: true })
    .waitFor();
  assert.equal(await exportDialog(timeline).count(), 0);
  console.log('Closed Timeline export and consumed-request lifecycle passed');

  await (
    await app.browserWindow(timeline)
  ).evaluate((window) => window.minimize());
  await clickExportMenu(main);
  await exportDialog(timeline).waitFor();
  assert.equal(
    await (
      await app.browserWindow(timeline)
    ).evaluate((window) => window.isMinimized()),
    false,
  );
  await exportDialog(timeline)
    .getByRole('button', { name: 'キャンセル', exact: true })
    .click();

  await clickExportMenu(timeline);
  await exportDialog(timeline).waitFor();
  assert.ok(
    await exportDialog(timeline)
      .getByRole('button', { name: '書き出し', exact: true })
      .evaluate(
        (button) => button.getBoundingClientRect().bottom <= window.innerHeight,
      ),
    'export actions must fit the short Timeline window',
  );
  if (process.env.E2E_SCREENSHOT_DIR) {
    await fs.mkdir(process.env.E2E_SCREENSHOT_DIR, { recursive: true });
    await timeline.screenshot({
      path: path.join(
        process.env.E2E_SCREENSHOT_DIR,
        'export-menu-timeline.png',
      ),
    });
  }
  await exportDialog(timeline)
    .getByLabel('ファイル名（連結時）/ プレフィックス')
    .fill('menu-export');
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [folder],
    });
  }, output);
  assert.equal(
    await exportDialog(timeline)
      .getByRole('button', { name: '書き出し', exact: true })
      .isDisabled(),
    true,
  );
  await exportDialog(timeline)
    .getByRole('radio', { name: '含める', exact: true })
    .check();
  const progressPromise = app.waitForEvent('window');
  await exportDialog(timeline)
    .getByRole('button', { name: '書き出し', exact: true })
    .click();
  const progress = await progressPromise;
  await progress
    .getByText('書き出し完了', { exact: true })
    .waitFor({ timeout: 60000 });
  const files = (await fs.readdir(output)).filter((name) =>
    name.endsWith('.mp4'),
  );
  assert.equal(files.length, 1);
  const probe = JSON.parse(
    execFileSync(
      ffprobePath,
      [
        '-v',
        'error',
        '-show_format',
        '-show_streams',
        '-of',
        'json',
        path.join(output, files[0]),
      ],
      { encoding: 'utf8' },
    ),
  );
  assert.ok(Math.abs(Number(probe.format.duration) - 2) < 0.2);
  assert.ok(
    probe.streams.some(
      (stream) => stream.codec_type === 'video' && stream.width === 320,
    ),
  );
  console.log(
    'Native menu -> export dialog -> destination -> FFmpeg output passed',
  );

  const playlistPath = path.join(dir, 'review.stpl');
  await fs.mkdir(playlistPath);
  await fs.writeFile(
    path.join(playlistPath, 'playlist.json'),
    JSON.stringify({
      id: 'review',
      name: 'Export review',
      type: 'reference',
      rows: [{ id: 'review-theme', name: 'ORG REVIEW', enabled: true, order: 0 }],
      createdAt: 1,
      updatedAt: 1,
      items: [
        {
          id: 'review-one',
          timelineItemId: 'one',
          actionName: 'SOURCE ALPHA',
          rowId: 'review-theme',
          startTime: 1,
          endTime: 2,
          addedAt: 1,
          videoSource: path.join(packagePath, 'videos/video.mp4'),
        },
      ],
    }),
  );
  const reviewPromise = app.waitForEvent('window');
  await main.evaluate(
    (folder) => window.electronAPI.playlist.loadPlaylistFile(folder),
    playlistPath,
  );
  const review = await reviewPromise;
  await review.getByTestId('organizer-clip-review-one').waitFor();
  const toggle = review.getByRole('button', { name: '場面テキストを表示' });
  const overlay = review.getByRole('group', { name: '映像の場面テキスト' });
  await review.getByTestId('playlist-review-area').hover({ position: { x: 30, y: 30 } });
  await toggle.click();
  await overlay.getByText('#1 ORG REVIEW', { exact: true }).waitFor();
  assert.equal(await overlay.getByText(/SOURCE ALPHA/).count(), 0);
  await review.getByTestId('organizer-clip-review-one').getByText('SOURCE ALPHA', { exact: true }).waitFor();
  await toggle.click();
  await overlay.waitFor({ state: 'detached' });
  console.log('PASS Organizer: preview uses the current row, original title remains visible');
  await clickExportMenu(review);
  const playlistDialog = review.getByRole('dialog', {
    name: 'プレイリストのMP4書き出し',
    exact: true,
  });
  await playlistDialog.waitFor();
  assert.equal(
    await exportDialog(timeline).count(),
    0,
    'Playlist menu must not open Timeline export',
  );
  await playlistDialog
    .getByLabel('ファイル名 (拡張子不要)')
    .fill('playlist-menu');
  const oldProgressClosed = progress.waitForEvent('close');
  await (
    await app.browserWindow(progress)
  ).evaluate((window) => window.close());
  await oldProgressClosed;
  assert.equal(
    await playlistDialog
      .getByRole('button', { name: '書き出す', exact: true })
      .isDisabled(),
    true,
  );
  await playlistDialog
    .getByRole('radio', { name: '含める', exact: true })
    .check();
  await playlistDialog.getByRole('combobox', { name: '確認するクリップ' })
    .getByText(/ORG REVIEW/).waitFor();
  await playlistDialog.getByRole('img', { name: '書き出し映像のテキスト配置' }).waitFor();
  const playlistProgressPromise = app.waitForEvent('window');
  await playlistDialog
    .getByRole('button', { name: '書き出す', exact: true })
    .click();
  const playlistProgress = await playlistProgressPromise;
  await playlistProgress
    .getByText('書き出し完了', { exact: true })
    .waitFor({ timeout: 60000 });
  const playlistFiles = (await fs.readdir(output)).filter(
    (name) => name.startsWith('playlist-menu') && name.endsWith('.mp4'),
  );
  assert.equal(playlistFiles.length, 1);
  const duration = Number(
    execFileSync(
      ffprobePath,
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=nw=1:nk=1',
        path.join(output, playlistFiles[0]),
      ],
      { encoding: 'utf8' },
    ),
  );
  assert.ok(
    Math.abs(duration - 1) < 0.2,
    'Playlist export must use its own clip range',
  );
  const renderFrame = [
    '-v', 'error', '-ss', '0.5', '-i', path.join(output, playlistFiles[0]),
    '-frames:v', '1',
  ];
  const rgb = execFileSync(ffmpegPath, [
    ...renderFrame, '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1',
  ]);
  let whitePixels = 0;
  for (let i = rgb.length - 320 * 30 * 3; i < rgb.length; i += 3) {
    if (rgb[i] > 150 && rgb[i + 1] > 150 && rgb[i + 2] > 150) whitePixels++;
  }
  assert.ok(whitePixels > 5, 'exported MP4 must contain visible text on the solid blue fixture');
  if (process.env.E2E_SCREENSHOT_DIR) {
    execFileSync(ffmpegPath, [
      ...renderFrame, '-vf', 'scale=1280:720',
      path.join(process.env.E2E_SCREENSHOT_DIR, 'playlist-organizer-row-overlay.png'),
    ]);
  }
  console.log('Playlist native menu -> its own dialog -> FFmpeg output passed');
  await verifyOrganizerOverlayPixels({
    app, main, dir, output, original: path.join(output, playlistFiles[0]),
    playlistPath, progress: playlistProgress, clickExportMenu,
  });
  await exercisePlaylistSorter({ app, main, dir, output, clickExportMenu });
} finally {
  await app.close().catch(() => undefined);
  await fs.rm(dir, { recursive: true, force: true });
}

await exerciseFractionalClipExport(clickVideoExport);
