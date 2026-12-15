import { verifyStatisticalDashboard } from './e2e-statistical-dashboard.mjs';
import { verifySecondPackageMatrix } from './e2e-front-timeline-matrix.mjs';
import { verifyGroupedFind, seedGroupedFind } from './e2e-grouped-find.mjs';
import { openTimelineFind } from './e2e-front-timeline-find.mjs';
import { verifyLabelRateReport } from './e2e-label-rate-report.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { verifyScrumReport } from './e2e-scrum-rate-report.mjs';
import { fixtureH264Encoder, primaryModifier } from './e2e-platform.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';
import { resizeTimelineReviewWindow } from './e2e-timeline-review-resize.mjs';
import { verifySavedPlaylistLoadDelivery } from './e2e-playlist-load-delivery.mjs';
import { verifyMatrixPlaylist } from './e2e-matrix-playlist.mjs';
import { verifyPlaylistDocumentIdentity } from './e2e-playlist-document-identity.mjs';

const work = await fs.mkdtemp(path.join(os.tmpdir(), 'sportaglytics-ux-'));
const packagePath = path.join(work, 'Synthetic-review.stpkg');
const profile = path.join(work, 'profile');
await fs.mkdir(path.join(packagePath, '.metadata'), { recursive: true });
await fs.mkdir(path.join(packagePath, 'videos'));
execFileSync(ffmpegPath, [
  '-hide_banner',
  '-loglevel',
  'error',
  '-f',
  'lavfi',
  '-i',
  'testsrc2=size=320x180:rate=24:duration=60',
  '-threads',
  '2',
  '-c:v',
  fixtureH264Encoder,
  '-pix_fmt',
  'yuv420p',
  '-y',
  path.join(packagePath, 'videos/synthetic.mp4'),
]);
const names = Array.from({ length: 24 }, (_, i) =>
  i === 23
    ? 'Blue / ラインブレイク：長いアクション名で幅と検索を確認する'
    : `Red / ${['Attack', 'Defense', 'Tackle', 'Kick', 'Scrum', 'Lineout'][i % 6]} ${Math.floor(i / 6 + 1)}`,
);
function scrumOutcomes(index) {
  const row = index % 24;
  const number = Math.floor(index / 24);
  const outcomes = ['勝ち', '相手反則', '負け', '自チーム反則', 'その他'];
  const outcome =
    row === 4
      ? outcomes[number]
      : row === 10 && number < 4
        ? '負け'
        : undefined;
  return outcome ? [{ group: 'スクラム結果', name: outcome }] : [];
}
const document = {
  version: 2,
  rows: names.map((name, i) => ({
    id: `row-${i}`,
    name,
    color: i % 2 ? '#2277aa' : '#bb5533',
  })),
  instances: Array.from({ length: 240 }, (_, i) => ({
    id: `instance-${i}`,
    actionName: names[i % 24],
    startTime: (i % 10) * 5 + 1,
    endTime: (i % 10) * 5 + 3,
    memo: i === 239 ? '終盤の幅を使った攻撃。'.repeat(25) : `合成ノート ${i}`,
    labels: [
      { group: '結果', name: i % 2 ? '成功' : '継続' },
      ...scrumOutcomes(i),
      ...(i % 24 === 5
        ? [{ group: '位置', name: Math.floor(i / 24) % 2 ? '後方' : '前方' }]
        : []),
    ],
    color: i % 2 ? '#2277aa' : '#bb5533',
  })),
};
const groupedFind = process.argv.includes('--grouped-find');
if (groupedFind) seedGroupedFind(document);
await fs.writeFile(
  path.join(packagePath, 'timeline.json'),
  JSON.stringify(document),
);
await fs.writeFile(
  path.join(packagePath, '.metadata/config.json'),
  JSON.stringify({
    team1Name: 'Red',
    team2Name: 'Blue',
    primaryAngleId: 'angle-1',
    angles: [
      {
        id: 'angle-1',
        name: 'Synthetic camera',
        sourceKind: 'local',
        relativePath: 'videos/synthetic.mp4',
        clips: [
          {
            id: 'clip-1',
            sourceKind: 'local',
            relativePath: 'videos/synthetic.mp4',
            gapBeforeSeconds: 0,
            timelineStartSeconds: 0,
            durationSeconds: 60,
          },
        ],
      },
    ],
  }),
);
let app;
const stopApp = async () => {
  // Only this harness's isolated process is destroyed; discard its synthetic Playlist.
  await app
    ?.evaluate(({ BrowserWindow }) => {
      for (const window of BrowserWindow.getAllWindows()) window.destroy();
    })
    .catch(() => {});
  await app?.close().catch(() => {});
};
const clickReviewAction = async (page, name) => {
  await page.getByRole('button', { name: '場面の操作', exact: true }).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
};
const screenshot = async (page, name) => {
  if (!process.env.E2E_SCREENSHOT_DIR) return;
  await fs.mkdir(process.env.E2E_SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(process.env.E2E_SCREENSHOT_DIR, `${name}.png`),
  });
};
const route = async (hash) => {
  for (let n = 0; n < 100; n++) {
    const page = app
      .windows()
      .find((candidate) => new URL(candidate.url()).hash === hash);
    if (page) return page;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Window missing: ${hash}`);
};
const clickMenu = async (label, page) => {
  const id = await (
    await app.browserWindow(page)
  ).evaluate((window) => window.id);
  await app.evaluate(
    ({ Menu, BrowserWindow }, { label, id }) => {
      const find = (items) => {
        for (const item of items) {
          if (item.label === label) return item;
          const nested = item.submenu && find(item.submenu.items);
          if (nested) return nested;
        }
      };
      const item = find(Menu.getApplicationMenu().items);
      if (!item) throw new Error(`Menu item missing: ${label}`);
      item.click(item, BrowserWindow.fromId(id));
    },
    { label, id },
  );
};
const waitForSavedNote = async () => {
  for (let n = 0; n < 100; n++) {
    let saved;
    try {
      saved = JSON.parse(
        await fs.readFile(path.join(packagePath, 'timeline.json'), 'utf8'),
      );
    } catch (error) {
      // A poll can observe writeFile's brief truncation before its complete JSON arrives.
      if (!(error instanceof SyntaxError)) throw error;
    }
    if (
      saved?.instances.find((item) => item.id === 'instance-239')?.memo ===
      '確認済み・終盤'
    )
      return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Edited note was not saved');
};
async function exerciseReview() {
  app = await electron.launch(getElectronLaunchOptions(profile));
  let main = await app.firstWindow();
  await main.evaluate(() =>
    localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
  );
  await main.reload();
  await main
    .getByRole('button', { name: '新しいパッケージを作成', exact: true })
    .click();
  await main.getByRole('dialog').waitFor();
  await main.keyboard.press('Escape');
  await main.getByRole('dialog').waitFor({ state: 'hidden' });
  // Native dialog adapters are deterministic. Finder/Explorer itself is outside this test.
  await app.evaluate(({ dialog }) => {
    dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
  });
  await main
    .getByRole('button', { name: 'パッケージを開く', exact: true })
    .click();
  await main
    .getByRole('button', { name: '新しいパッケージを作成', exact: true })
    .waitFor();
  await app.evaluate(
    ({ app: nativeApp }, file) =>
      nativeApp.emit('open-file', { preventDefault() {} }, file),
    packagePath,
  );
  let timeline = await route('#/timeline');
  let find, search, detail;
  const openFind = async (menu = false) => {
    find = await openTimelineFind(app, timeline, menu);
    search = find.getByRole('textbox', { name: '行名・ラベル・ノートを検索' });
    detail = find.getByRole('region', { name: '選択した場面の詳細' });
  };
  await timeline
    .getByRole('region', { name: 'タイムライン', exact: true })
    .waitFor();
  await main.waitForFunction(
    () => document.querySelector('video')?.readyState >= 2,
  );
  if (groupedFind) return verifyGroupedFind(app, timeline, main, packagePath, work);
  const initialBounds = await timeline
    .getByRole('region', { name: 'タイムライン', exact: true })
    .boundingBox();
  await screenshot(timeline, 'ux-review-closed');
  const beforeSearch = JSON.parse(
    await fs.readFile(path.join(packagePath, 'timeline.json'), 'utf8'),
  );
  const fixtureClip = timeline.getByTestId('timeline-instance-instance-0');
  await fixtureClip.focus();
  await fixtureClip.press('Enter');
  const focusedEditor = timeline
    .getByRole('dialog')
    .getByRole('textbox', { name: 'ノート', exact: true });
  await focusedEditor.focus();
  await focusedEditor.press('ControlOrMeta+f');
  assert.ok(!app.windows().some((p) => p.url().endsWith('#/find')));
  await timeline
    .getByRole('button', { name: 'キャンセル', exact: true })
    .click();
  assert.equal(
    await timeline.evaluate(() =>
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'f',
          metaKey: navigator.platform.includes('Mac'),
          ctrlKey: !navigator.platform.includes('Mac'),
          isComposing: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
    ),
    true,
  );
  assert.ok(!app.windows().some((p) => p.url().endsWith('#/find')));
  await openFind(true);

  await search.fill('終盤');
  await search.evaluate((input) => {
    for (const key of ['Enter', 'Escape'])
      input.dispatchEvent(
        new KeyboardEvent('keydown', {
          key,
          isComposing: true,
          bubbles: true,
          cancelable: true,
        }),
      );
  });
  assert.equal(await search.inputValue(), '終盤');
  assert.notEqual(
    await timeline
      .getByTestId('timeline-instance-instance-239')
      .getAttribute('aria-pressed'),
    'true',
  );
  const start = performance.now();
  await find.keyboard.press('Enter');
  await main.waitForFunction(
    () => Math.abs(document.querySelector('video').currentTime - 46) < 0.05,
  );
  const searchMs = Math.round(performance.now() - start);
  await clickReviewAction(find, '場面を再生');
  await main.getByRole('button', { name: 'レビューを終了' }).click();

  await find.getByRole('status').filter({ hasText: '1 / 240' }).waitFor();
  const targetClip = timeline.getByTestId('timeline-instance-instance-239');
  await timeline.waitForFunction(() => {
    const item = document.querySelector(
      '[data-timeline-item-id="instance-239"]',
    );
    const pane = document.querySelector(
      '[role="region"][aria-label="タイムライン"]',
    );
    if (!item || !pane) return false;
    const lane = item.getBoundingClientRect(),
      viewport = pane.getBoundingClientRect();
    return lane.y >= viewport.y && lane.bottom <= viewport.bottom;
  });
  const lane = await targetClip.boundingBox();
  const viewport = await timeline
    .getByRole('region', { name: 'タイムライン', exact: true })
    .boundingBox();
  assert.ok(
    lane.y >= viewport.y &&
      lane.y + lane.height <= viewport.y + viewport.height,
  );

  assert.ok((await detail.innerText()).includes(document.instances[239].memo));
  assert.equal(
    await timeline
      .getByTestId('timeline-instance-instance-239')
      .getAttribute('aria-pressed'),
    'true',
  );
  await screenshot(find, 'ux-review-search');
  assert.deepEqual(
    JSON.parse(
      await fs.readFile(path.join(packagePath, 'timeline.json'), 'utf8'),
    ),
    beforeSearch,
    'Search and selection must not change the saved document',
  );
  await search.fill('該当しない語');
  await find.getByText('一致する場面がありません', { exact: true }).waitFor();
  assert.equal(
    await find
      .getByRole('button', { name: '場面の操作', exact: true })
      .isDisabled(),
    true,
  );
  assert.equal(await targetClip.getAttribute('aria-pressed'), 'true');
  await screenshot(find, 'ux-review-no-match');
  await find.keyboard.press('Escape');
  assert.equal(await search.inputValue(), '');
  await find.getByRole('button', { name: '詳細へ移動', exact: true }).click();
  assert.equal(
    await detail.evaluate((element) => element === document.activeElement),
    true,
  );
  assert.ok(
    (
      await find
        .getByRole('list', { name: '場面検索の結果' })
        .getByRole('button')
        .first()
        .getAttribute('aria-description')
    ).includes('結果:'),
  );
  await find.getByRole('button', { name: '次の40件', exact: true }).click();
  await find.getByRole('button', { name: '前の40件', exact: true }).click();
  await find.bringToFront();
  await search.focus();
  // Escape closes this renderer. Send the key from the surviving main process
  // so the dispatch acknowledgment does not race the expected window close.
  const findWindow = await app.browserWindow(find);
  await Promise.all([
    find.waitForEvent('close'),
    findWindow.evaluate((window) => {
      window.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
      window.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    }),
  ]);
  assert.ok(!timeline.isClosed() && !main.isClosed());
  const closedBounds = await timeline
    .getByRole('region', { name: 'タイムライン', exact: true })
    .boundingBox();
  assert.equal(
    Math.round(initialBounds.height),
    Math.round(closedBounds.height),
  );
  // Restore legacy same-action Tab jumps without leaving DOM focus behind.
  await timeline.getByTestId('timeline-instance-instance-239').focus();
  await timeline.keyboard.press('Tab');
  await timeline.waitForFunction(() => {
    const item = document.querySelector(
      '[data-timeline-item-id="instance-71"]',
    );
    return (
      item?.getAttribute('aria-pressed') === 'true' &&
      item === document.activeElement
    );
  });
  await main.waitForFunction(
    () => Math.abs(document.querySelector('video').currentTime - 6) < 0.05,
  );
  await timeline.keyboard.press('Enter');
  assert.equal(
    await timeline
      .getByRole('dialog')
      .getByRole('textbox', { name: 'ノート', exact: true })
      .inputValue(),
    document.instances[71].memo,
  );
  await timeline
    .getByRole('button', { name: 'キャンセル', exact: true })
    .click();
  await timeline.keyboard.press('Shift+Tab');
  await timeline.waitForFunction(() => {
    const item = document.querySelector(
      '[data-timeline-item-id="instance-239"]',
    );
    return (
      item?.getAttribute('aria-pressed') === 'true' &&
      item === document.activeElement
    );
  });
  await main.waitForFunction(
    () => Math.abs(document.querySelector('video').currentTime - 46) < 0.05,
  );
  await timeline.keyboard.press('Alt+ArrowDown');
  await timeline.waitForFunction(
    () =>
      document
        .querySelector('[data-timeline-item-id="instance-71"]')
        ?.getAttribute('aria-pressed') === 'true',
  );
  await main.waitForFunction(
    () => Math.abs(document.querySelector('video').currentTime - 6) < 0.05,
  );
  await timeline.keyboard.press('Alt+ArrowUp');
  await timeline.waitForFunction(
    () =>
      document
        .querySelector('[data-timeline-item-id="instance-239"]')
        ?.getAttribute('aria-pressed') === 'true',
  );
  await main.waitForFunction(
    () => Math.abs(document.querySelector('video').currentTime - 46) < 0.05,
  );
  // Escape releases the action-navigation context for ordinary Tab movement.
  await timeline.keyboard.press('Escape');
  await timeline.waitForFunction(
    () =>
      !document.querySelector('[data-timeline-item-id][aria-pressed="true"]'),
  );
  await timeline.keyboard.press('Tab');
  assert.notEqual(
    await timeline.evaluate(() =>
      document.activeElement?.getAttribute('data-timeline-item-id'),
    ),
    'instance-239',
  );
  await timeline.getByTestId('timeline-instance-instance-239').click();
  await openFind();
  await search.focus();
  await find.keyboard.press('Tab');
  assert.equal(
    await search.evaluate((element) => element === document.activeElement),
    false,
  );
  assert.equal(
    await timeline
      .getByTestId('timeline-instance-instance-239')
      .getAttribute('aria-pressed'),
    'true',
  );
  await openFind();
  await search.fill('終盤');
  await find.keyboard.press('Enter');
  await resizeTimelineReviewWindow(app, timeline, 720, 460);
  await screenshot(find, 'ux-review-compact');
  assert.equal(
    await timeline
      .getByRole('region', { name: 'タイムライン', exact: true })
      .isVisible(),
    true,
  );
  assert.equal(
    await timeline.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await resizeTimelineReviewWindow(app, timeline, 720, 300);
  const reviewPane = find.getByRole('complementary', {
    name: '場面を検索',
    exact: true,
  });
  assert.equal(
    await reviewPane.evaluate((element) => getComputedStyle(element).overflowY),
    'hidden',
  );

  await screenshot(find, 'ux-review-min-height');
  const closeBounds = await find
    .getByRole('button', { name: '場面検索を閉じる' })
    .boundingBox();
  const inputBounds = await search.boundingBox();
  const paneBounds = await reviewPane.boundingBox();
  assert.ok(closeBounds.y >= paneBounds.y && inputBounds.y >= paneBounds.y);
  assert.ok(
    inputBounds.y + inputBounds.height <= paneBounds.y + paneBounds.height,
  );
  await clickReviewAction(find, 'Timelineで表示');
  await timeline.getByTestId('timeline-instance-instance-239').waitFor();
  await timeline.waitForFunction(() => document.hasFocus());
  assert.equal(
    await timeline
      .getByRole('region', { name: 'タイムライン', exact: true })
      .isVisible(),
    true,
  );
  await (
    await app.browserWindow(timeline)
  ).evaluate((window) => window.setSize(1280, 420));
  await openFind();
  await search.fill('終盤');
  await find.keyboard.press('Enter');
  await clickReviewAction(find, '編集');
  await timeline
    .getByRole('dialog')
    .getByRole('textbox', { name: 'ノート', exact: true })
    .fill('Escで破棄する変更');
  await timeline.keyboard.press('Escape');
  await timeline.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(await search.inputValue(), '終盤');
  assert.deepEqual(
    JSON.parse(
      await fs.readFile(path.join(packagePath, 'timeline.json'), 'utf8'),
    ),
    beforeSearch,
  );
  await clickReviewAction(find, '編集');
  await timeline
    .getByRole('dialog')
    .getByRole('textbox', { name: 'ノート', exact: true })
    .fill('未保存の変更');
  await timeline
    .getByRole('button', { name: 'キャンセル', exact: true })
    .click();
  assert.ok((await detail.innerText()).includes(document.instances[239].memo));
  assert.deepEqual(
    JSON.parse(
      await fs.readFile(path.join(packagePath, 'timeline.json'), 'utf8'),
    ),
    beforeSearch,
  );
  await clickReviewAction(find, '編集');
  await timeline
    .getByRole('dialog')
    .getByRole('textbox', { name: 'ノート', exact: true })
    .fill('確認済み・終盤');
  await timeline.getByRole('button', { name: '保存', exact: true }).click();
  await waitForSavedNote();
  const editedDocument = {
    ...document,
    instances: document.instances.map((item) =>
      item.id === 'instance-239' ? { ...item, memo: '確認済み・終盤' } : item,
    ),
  };
  assert.deepEqual(
    JSON.parse(
      await fs.readFile(path.join(packagePath, 'timeline.json'), 'utf8'),
    ),
    editedDocument,
  );
  console.log('Edited note saved');
  await detail.getByText('確認済み・終盤', { exact: true }).waitFor();
  // Force the first receiver to load after the former 500ms sender delay.
  // This delays the real renderer; item delivery and all existing assertions stay real.
  await app.evaluate(({ BrowserWindow }) => {
    const loadURL = BrowserWindow.prototype.loadURL;
    BrowserWindow.prototype.loadURL = function (url, ...options) {
      if (url.includes('#/playlist')) {
        BrowserWindow.prototype.loadURL = loadURL;
        return new Promise((resolve) => setTimeout(resolve, 1500)).then(() =>
          loadURL.call(this, url, ...options),
        );
      }
      return loadURL.call(this, url, ...options);
    };
  });
  await clickReviewAction(find, 'Playlistに追加');
  const playlist = await route('#/playlist');
  await playlist
    .getByTestId(/^organizer-clip-/)
    .first()
    .click();
  await playlist.getByRole('textbox', { name: 'クリップのノート' }).waitFor();
  assert.equal(
    await playlist
      .getByRole('textbox', { name: 'クリップのノート' })
      .inputValue(),
    '確認済み・終盤',
  );
  console.log('Playlist handoff verified');
  await screenshot(playlist, 'ux-review-playlist');
  // The previous assertion uses a disposable unsaved document. Close it so
  // the saved-document load/reload probe has exactly one destination;
  // multi-destination choosing and cancel are covered in e2e-playlist-open-menu.
  await Promise.all([
    playlist.waitForEvent('close', { timeout: 5000 }),
    (await app.browserWindow(playlist)).evaluate((window) => window.destroy()),
  ]);
  const findPlaylist = path.join(work, 'Find matches.stpl');
  const findDocument = path.join(findPlaylist, 'playlist.json');
  await fs.mkdir(findPlaylist);
  await fs.writeFile(
    findDocument,
    JSON.stringify({
      id: 'find-all',
      name: 'Find matches',
      type: 'reference',
      rows: [],
      items: [],
      schemaVersion: 2,
      createdAt: 1,
      updatedAt: 1,
    }),
  );
  await main.evaluate(
    (file) => window.electronAPI.playlist.loadPlaylistFile(file),
    findPlaylist,
  );
  const matchesPlaylist = await route('#/playlist');
  await matchesPlaylist.getByTestId('playlist-organizer').waitFor();
  await matchesPlaylist.getByTitle('Find matches', { exact: true }).waitFor();
  await search.fill('継続');
  await find.getByText('120 / 240 件').waitFor();
  await find.getByRole('button', { name: '次の40件' }).click();
  await clickReviewAction(find, '検索結果をプレイリストに追加（120件）');
  await matchesPlaylist.waitForFunction(
    () =>
      document.querySelectorAll('[data-testid^="organizer-clip-"]').length ===
      120,
  );
  // The preceding Find action belongs to Timeline. A user's save shortcut
  // must reach the loaded destination playlist after it becomes the key window.
  const savedWindow = await app.browserWindow(matchesPlaylist);
  try {
    console.log(
      'Find destination focused before save:',
      await savedWindow.evaluate((win) => win.isFocused()),
    );
    await savedWindow.evaluate((win) => win.focus());
    await matchesPlaylist.waitForFunction(() => document.hasFocus());
    assert.equal(await savedWindow.evaluate((win) => win.isFocused()), true);
    await matchesPlaylist.keyboard.press(primaryModifier + '+s');
  } finally {
    await savedWindow.dispose();
  }
  let delivered = [];
  for (let i = 0; i < 80; i++) {
    delivered = JSON.parse(await fs.readFile(findDocument, 'utf8')).items;
    if (delivered.length === 120) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const expectedFind = editedDocument.instances.filter((item) =>
    item.labels?.some((label) => label.name === '継続'),
  );
  const byId = (a, b) => a[0].localeCompare(b[0]);
  assert.deepEqual(
    delivered.map((x) => [x.timelineItemId, x.startTime, x.endTime]).sort(byId),
    expectedFind.map((x) => [x.id, x.startTime, x.endTime]).sort(byId),
  );
  await Promise.all([
    matchesPlaylist.waitForEvent('close'),
    (await app.browserWindow(matchesPlaylist)).evaluate((win) => win.destroy()),
  ]);
  console.log(
    'Find: all 120 matching scene IDs and ranges saved from the second results page',
  );
  await verifySavedPlaylistLoadDelivery(
    app,
    main,
    work,
    path.join(packagePath, 'videos/synthetic.mp4'),
  );
  await verifyPlaylistDocumentIdentity(
    app,
    main,
    work,
    path.join(packagePath, 'videos/synthetic.mp4'),
    screenshot,
  );
  await resizeTimelineReviewWindow(app, timeline, 720, 300);
  await timeline
    .getByRole('button', { name: 'Matrix を開く', exact: true })
    .click();
  const analysis = await route('#/analysis');
  await analysis
    .getByRole('tab', { name: 'クロス集計', selected: true })
    .waitFor();
  await clickMenu('Matrix を開く', timeline);
  await analysis
    .getByText('対象データ数: 240 / 240', { exact: true })
    .waitFor();
  await analysis.getByRole('button', { name: '軸設定を変更' }).click();
  const columnType = analysis.locator('[id="列軸-type-select"]');
  await columnType.click();
  await analysis
    .getByRole('option', { name: 'ラベルグループ', exact: true })
    .click();
  await analysis.locator('[id="列軸-group-select"]').click();
  await analysis
    .getByRole('option', { name: '全てのラベル', exact: true })
    .click();
  await analysis.keyboard.press('Escape');
  const matrixCell = analysis
    .getByRole('button', { name: /、[0-9]+件を再生$/ })
    .first();
  const details = analysis.getByRole('button', { name: '場面一覧' });
  await matrixCell.click();
  assert.equal(await details.isEnabled(), true);
  assert.equal(await main.getByText(/^映像レビュー /).count(), 0);
  await matrixCell.dblclick();
  await main.getByText(/^映像レビュー 1 \/ [0-9]+$/).waitFor();
  await main.getByRole('button', { name: 'レビューを終了' }).click();
  await main.getByText(/^映像レビュー /).waitFor({ state: 'hidden' });
  for (const heading of [/、行の映像を再生$/, /、列の映像を再生$/]) {
    await analysis.getByRole('button', { name: heading }).first().dblclick();
    await main.getByText(/^映像レビュー 1 \/ [0-9]+$/).waitFor();
    await main.getByRole('button', { name: 'レビューを終了' }).click();
    await main.getByText(/^映像レビュー /).waitFor({ state: 'hidden' });
  }
  await verifyMatrixPlaylist({
    app,
    main,
    analysis,
    route,
    work,
    instances: editedDocument.instances,
  });
  // Real renderer reload discards its listener while the owner document remains
  // unchanged. It must recover the same 240 scenes through the ready handshake.
  await analysis.reload();
  await analysis.getByRole('tab', { name: 'クロス集計', exact: true }).click();
  await analysis
    .getByText('対象データ数: 240 / 240', { exact: true })
    .waitFor();
  const analysisSnapshot = await analysis.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const api = window.electronAPI.analysis;
        const timeout = setTimeout(() => {
          api.offSync(receive);
          reject(new Error('Analysis ready sync missing'));
        }, 10000);
        const receive = (payload) => {
          clearTimeout(timeout);
          api.offSync(receive);
          resolve(payload);
        };
        api.onSync(receive);
        api.requestSync();
      }),
  );
  assert.equal(analysisSnapshot.timeline.length, 240);
  assert.equal(
    analysisSnapshot.timeline.find((item) => item.id === 'instance-239').memo,
    '確認済み・終盤',
  );
  await screenshot(analysis, 'ux-review-analysis');
  console.log('Analysis menu initial sync verified');
  await verifyLabelRateReport({ app, analysis, main, route });
  await verifyScrumReport({
    app,
    analysis,
    main,
    route,
    work,
    instances: editedDocument.instances,
  });
  await verifySecondPackageMatrix(app, analysis, timeline, packagePath, work);
  await verifyStatisticalDashboard(app, analysis, work);
  await stopApp();
  app = await electron.launch(getElectronLaunchOptions(profile));
  main = await app.firstWindow();
  await main.getByText('Synthetic-review.stpkg', { exact: true }).click();
  timeline = await route('#/timeline');
  await timeline
    .getByRole('region', { name: 'タイムライン', exact: true })
    .waitFor();
  await openFind();
  await find.getByRole('textbox').fill('確認済み');
  await find.keyboard.press('Enter');
  await find
    .getByRole('region', { name: '選択した場面の詳細' })
    .getByText('確認済み・終盤', { exact: true })
    .waitFor();
  await main.waitForFunction(() => {
    const video = document.querySelector('video');
    return (
      video?.readyState >= 2 && video.currentSrc.endsWith('/synthetic.mp4')
    );
  });
  assert.deepEqual(
    JSON.parse(
      await fs.readFile(path.join(packagePath, 'timeline.json'), 'utf8'),
    ),
    editedDocument,
  );
  const savedConfig = JSON.parse(
    await fs.readFile(path.join(packagePath, '.metadata/config.json'), 'utf8'),
  );
  assert.equal(savedConfig.angles[0].relativePath, 'videos/synthetic.mp4');
  assert.equal(
    savedConfig.angles[0].clips[0].relativePath,
    'videos/synthetic.mp4',
  );
  await stopApp();
  const heldPackage = `${packagePath}.held`;
  await fs.rename(packagePath, heldPackage);
  app = await electron.launch(getElectronLaunchOptions(profile));
  main = await app.firstWindow();
  await main.getByText('Synthetic-review.stpkg', { exact: true }).click();
  await main
    .getByRole('alert')
    .filter({
      hasText: 'パッケージを開けませんでした',
    })
    .waitFor();
  await fs.rename(heldPackage, packagePath);
  await main.getByRole('button', { name: 'もう一度開く', exact: true }).click();
  timeline = await route('#/timeline');
  await timeline
    .getByRole('region', { name: 'タイムライン', exact: true })
    .waitFor();
  await main.waitForFunction(
    () => document.querySelector('video')?.readyState >= 2,
  );
  await stopApp();
  await fs.writeFile(
    path.join(packagePath, 'timeline.json'),
    JSON.stringify({ version: 2, rows: document.rows, instances: [] }),
  );
  app = await electron.launch(getElectronLaunchOptions(profile));
  main = await app.firstWindow();
  await main.getByText('Synthetic-review.stpkg', { exact: true }).click();
  timeline = await route('#/timeline');
  await timeline
    .getByRole('region', { name: 'タイムライン', exact: true })
    .waitFor();
  await openFind();
  await find.getByText('まだタグがありません', { exact: true }).waitFor();
  await screenshot(find, 'ux-review-empty');
  console.log(
    JSON.stringify({
      result: 'passed',
      clips: 240,
      searchToVideoMs: searchMs,
      closedTimelineHeight: Math.round(closedBounds.height),
      checks: [
        'wizard cancel',
        'file-dialog adapter cancel',
        'native package open',
        'search and 46s video seek',
        'full note',
        'no mutation',
        'no match and clear',
        'pagination',
        'Tab/Shift+Tab action jumps, wrap, DOM focus, Alt aliases, Escape and native input focus',
        'compact close',
        'dedicated Find access at minimum timeline height',
        'edit cancel and save',
        'Playlist handoff',
        'analysis menu initial sync',
        'recent reopen',
        'composition guard and saved document/video path preservation',
        'missing package and retry after restoration',
        'empty tags and Coding guidance',
        'matched-only detail without document selection change',
        'detail skip and accessible result descriptions',
        'sticky controls and Timeline reveal',
        'dialog Escape preserves review query',
      ],
    }),
  );
}
try {
  await exerciseReview();
} catch (error) {
  console.error(error);
  throw error;
} finally {
  await stopApp();
  await fs.rm(work, { recursive: true, force: true });
}
