import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect } from 'playwright/test';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { primaryModifier } from './e2e-platform.mjs';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'stg-report-template-'));
const profile = path.join(root, 'profile');
const first = path.join(root, 'Synthetic-first-run.stpkg');
const second = path.join(root, 'Another-match.stpkg');
const copy = path.join(root, 'My Scrum.stcw');
const stock = 'src/shared/codeWindowReport/templates/scrum.stcw';
const original = await fs.readFile(stock);
const read = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
const button = (page, name) => page.getByRole('button', { name, exact: true });
function document(row, prefix, lossesOnly = false) {
  const outcomes = ['勝ち', '相手反則', '負け', '自チーム反則'];
  const instances = Array.from({ length: 10 }, (_, i) => ({
    id: prefix + i,
    actionName: row,
    startTime: i + 1,
    endTime: i + 1.75,
    labels:
      i < 4
        ? [{ group: '結果', name: lossesOnly ? '負け' : outcomes[i] }]
        : [{ group: '地域', name: '勝ち' }],
  }));
  instances[0].labels.push({ ...instances[0].labels[0] });
  return {
    version: 2,
    rows: [row, '語彙', 'ラインアウト'].map((name) => ({
      id: name,
      name,
      color: '#123456',
    })),
    instances: [
      ...instances,
      ...Array.from({ length: 10 }, (_, i) => ({
        id: prefix + 'line' + i,
        actionName: 'ラインアウト',
        memo: '',
        startTime: i + 1,
        endTime: i + 1.5,
        labels: [
          { group: '結果', name: '成功' },
          { group: '位置', name: i % 2 ? '前方' : '後方' },
        ],
      })),
      {
        id: prefix + 'vocabulary',
        actionName: '語彙',
        startTime: 1,
        endTime: 2,
        labels: outcomes.map((name) => ({ group: '結果', name })),
      },
    ],
  };
}
const fixture = (row, prefix) => ({
  version: 3,
  active: '開始',
  timelines: [
    { name: '開始', document: document(row, prefix) },
    { name: '成功なし', document: document(row, prefix + 'other', true) },
    {
      name: '場面なし',
      document: {
        version: 2,
        rows: [{ id: row, name: row, color: '#123456' }],
        instances: [],
      },
    },
  ],
});
let app;
async function route(hash) {
  await expect
    .poll(() => app.windows().some((p) => p.url().endsWith(hash)))
    .toBe(true);
  return app.windows().find((p) => p.url().endsWith(hash));
}
async function menu(label, owner) {
  await (await app.browserWindow(owner)).evaluate((w) => w.focus());
  await app.evaluate(({ Menu, BrowserWindow }, label) => {
    function find(items) {
      for (const item of items) {
        if (item.label === label) return item;
        const nested = item.submenu && find(item.submenu.items);
        if (nested) return nested;
      }
    }
    const item = find(Menu.getApplicationMenu().items);
    if (!item) throw Error('Missing menu ' + label);
    item.click(item, BrowserWindow.getFocusedWindow());
  }, label);
}
async function start(pkg, firstRun) {
  app = await electron.launch(getElectronLaunchOptions(profile));
  const main = await app.firstWindow();
  if (firstRun) await button(main, 'スキップ').click();
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, pkg);
  await button(main, 'パッケージを開く').click();
  await route('#/timeline');
  await main.getByRole('combobox', { name: '表示するタイムライン' }).waitFor();
  return main;
}
async function choose(page, label, option) {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}
async function stop() {
  if (!app) return;
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
  );
  await app.close();
  app = undefined;
}
// A review advances automatically, even while the other window is still
// acknowledging the click. Observe the first scene before dispatching it.
async function review(main, trigger, count, interval) {
  const finish = button(main, 'レビューを終了');
  await expect(finish).toHaveCount(0);
  // The first lineout lasts 500 ms. Sample visible frames in the renderer,
  // independently of locator polling and the other window's click response.
  await main.evaluate(({ expected, interval }) => {
    const state = { seen: false, frame: 0 };
    globalThis.reportObservation = state;
    const sample = () => {
      const visible = Array.from(document.querySelectorAll('[role="status"]'))
        .some((node) => node.textContent.trim() === expected &&
          node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
          node.getBoundingClientRect().height > 0);
      if (visible && (!interval || Array.from(document.querySelectorAll('video')).some(
        (v) => !v.paused && v.currentTime >= interval[0] && v.currentTime < interval[1],
      ))) {
        state.seen = true;
        return;
      }
      state.frame = requestAnimationFrame(sample);
    };
    state.frame = requestAnimationFrame(sample);
  }, { expected: '映像レビュー 1 / ' + count, interval });
  try {
    await Promise.all([
      main.waitForFunction(() => globalThis.reportObservation.seen),
      trigger.click(),
    ]);
    await finish.click();
    await expect(finish).toHaveCount(0);
  } finally {
    await main.evaluate(() => {
      cancelAnimationFrame(globalThis.reportObservation.frame);
      delete globalThis.reportObservation;
    });
  }
}

async function reportWindow() {
  const page = await route('#/coding-panel');
  await expect(button(page, 'Report')).toHaveAttribute('aria-pressed', 'true');
  return page;
}
try {
  execFileSync(process.env.PYTHON ?? 'python3', [
    '-m',
    'zipfile',
    '-e',
    'samples/synthetic-first-run.stpkg.zip',
    root,
  ]);
  await fs.cp(first, second, { recursive: true });
  const firstData = fixture('スクラム', 'one'),
    secondData = fixture('セットプレー', 'two');
  const loss = {
    id: 'L',
    actionName: 'スクラム',
    startTime: 7,
    endTime: 8,
    memo: '',
    labels: [{ group: '結果', name: '負け' }],
  };
  const unrelated = {
    ...loss,
    id: 'elsewhere',
    actionName: 'ラインアウト',
    labels: [{ group: '結果', name: '勝ち' }],
  };
  for (const [name, instances] of [
    ['負けのみ', [loss]],
    ['他行に勝ち', [loss, unrelated]],
  ]) {
    secondData.timelines.push({
      name,
      document: {
        version: 2,
        rows: [...new Set(instances.map((i) => i.actionName))].map((name) => ({
          id: name,
          name,
          color: '#123456',
        })),
        instances,
      },
    });
  }
  await fs.writeFile(
    path.join(first, 'timeline.json'),
    JSON.stringify(firstData),
  );
  await fs.writeFile(
    path.join(second, 'timeline.json'),
    JSON.stringify(secondData),
  );
  let main = await start(first, true);
  const lineCopy = path.join(root, 'My Lineout.stcw');
  async function newFromStock(label, file) {
    await app.evaluate(({ dialog }, target) => {
      dialog.showSaveDialog = async () => ({
        canceled: false,
        filePath: target,
      });
    }, file);
    await menu(label, main);
    const panel = await reportWindow();
    await panel.getByRole('region', { name: label, exact: true }).waitFor();
    return panel;
  }
  let page = await newFromStock('ラインアウト成功率', lineCopy);
  await button(page, '100%（10 / 10場面）').waitFor();
  await button(page, '割当を編集').click();
  await page.getByRole('combobox', { name: '成功条件（すべて）' }).click();
  await page.getByRole('option', { name: '位置 / 前方', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('listbox').waitFor({ state: 'detached' });
  await review(main, button(page, '50%（5 / 10場面）'), 5, [2, 2.5]);
  await button(page, '保存').click();
  await expect
    .poll(
      async () =>
        (await read(lineCopy)).layout.report.cards[0].definition.success.length,
    )
    .toBe(2);
  page = await newFromStock('スクラム成功率', copy);
  const value = '50%（2 / 4場面）';
  await button(page, '割当を編集').click();
  await button(page, 'この行とラベルの対応を確定').click();
  await button(page, '割当を閉じる').click();
  await review(main, button(page, value), 2, [1, 2.75]);
  const destination = path.join(root, 'Evidence.stpl');
  await fs.mkdir(destination);
  const playlistFile = path.join(destination, 'playlist.json');
  await fs.writeFile(
    playlistFile,
    JSON.stringify({
      id: 'report',
      name: 'Evidence',
      type: 'reference',
      createdAt: 1,
      updatedAt: 1,
      schemaVersion: 2,
      rows: [],
      items: [],
    }),
  );
  await main.evaluate(
    (dir) => window.electronAPI.playlist.loadPlaylistFile(dir),
    destination,
  );
  const playlist = await route('#/playlist');
  await playlist.getByTestId('playlist-organizer').waitFor();
  await button(page, 'プレイリストに追加').click();
  await expect(playlist.getByTestId(/^organizer-clip-/)).toHaveCount(2);
  await (await app.browserWindow(playlist)).evaluate((w) => w.focus());
  await playlist
    .getByTestId(/^organizer-clip-/)
    .first()
    .click();
  await playlist.keyboard.press(primaryModifier + '+s');
  await expect
    .poll(async () =>
      (await read(playlistFile)).items.map((i) => [
        i.timelineItemId,
        i.startTime,
        i.endTime,
      ]),
    )
    .toEqual([
      ['one0', 1, 1.75],
      ['one1', 2, 2.75],
    ]);
  await choose(page, '対象タイムライン', '成功なし');
  await expect(button(page, '0%（0 / 4場面）')).toBeDisabled();
  assert.equal((await read(path.join(first, 'timeline.json'))).active, '開始');
  await button(page, '分母 4件').click();
  await review(main, button(page, '選んだ場面を再生'), 4);
  await button(page, 'プレイリストに追加').click();
  await expect(playlist.getByTestId(/^organizer-clip-/)).toHaveCount(6);
  await (await app.browserWindow(playlist)).evaluate((w) => w.focus());
  await playlist
    .getByTestId(/^organizer-clip-/)
    .first()
    .click();
  await playlist.keyboard.press(primaryModifier + '+s');
  await expect
    .poll(async () =>
      (await read(playlistFile)).items.map((i) => [
        i.timelineItemId,
        i.startTime,
        i.endTime,
      ]),
    )
    .toEqual([
      ['one0', 1, 1.75],
      ['one1', 2, 2.75],
      ...Array.from({ length: 4 }, (_, i) => ['oneother' + i, i + 1, i + 1.75]),
    ]);
  await choose(page, '対象タイムライン', '場面なし');
  await page.getByText('対象場面がありません（分母0件）').waitFor();
  // The Report has explicitly selected an empty source. The Timeline Matrix
  // must still show the front timeline of this package.
  const frontTimeline = await route('#/timeline');
  await frontTimeline.getByTestId('timeline-instance-one0').waitFor();
  await button(frontTimeline, 'Matrix を開く').click();
  const matrix = await route('#/analysis');
  await matrix.getByRole('tab', { name: 'クロス集計', selected: true }).waitFor();
  const frontCount = firstData.timelines[0].document.instances.length;
  await matrix.getByText('対象データ数: ' + frontCount + ' / ' + frontCount, { exact: true }).waitFor();
  await page.getByText('対象場面がありません（分母0件）').waitFor();
  assert.equal((await read(path.join(first, 'timeline.json'))).active, '開始');
  await matrix.close();
  await choose(page, '対象タイムライン', '開始');
  await button(page, '割当を編集').click();
  await page.getByRole('textbox', { name: '集計名' }).fill('保存済みの集計');
  await button(page, '半幅にする').click();
  await button(page, '保存').click();
  await expect
    .poll(async () => (await read(copy)).layout.report.cards[0].title)
    .toBe('保存済みの集計');
  const saved = await read(copy);
  assert.equal(saved.version, 5);
  assert.equal(saved.layout.report.cards[0].width, 1);
  assert.notEqual(saved.layout.id, JSON.parse(original).layout.id);
  assert.deepEqual(await read(path.join(first, 'timeline.json')), firstData);
  await stop();
  main = await start(second, false);
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, copy);
  await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu().getMenuItemById('open-code-window-file').click(),
  );
  page = await reportWindow();
  await page.getByText(/このタイムラインにない行・ラベル/).waitFor();
  assert.equal(await button(page, value).count(), 0);
  for (const source of ['負けのみ', '他行に勝ち']) {
    await choose(page, '対象タイムライン', source);
    await expect(button(page, '0%（0 / 1場面）')).toBeDisabled();
    await button(page, '分母 1件').click();
    await review(main, button(page, '選んだ場面を再生'), 1, [7, 8]);
    const lossDest = path.join(root, source + '.stpl');
    await fs.mkdir(lossDest);
    const lossFile = path.join(lossDest, 'playlist.json');
    await fs.writeFile(
      lossFile,
      JSON.stringify({
        id: source,
        name: 'Loss review',
        type: 'reference',
        createdAt: 1,
        updatedAt: 1,
        schemaVersion: 2,
        rows: [],
        items: [],
      }),
    );
    await main.evaluate(
      (dir) => window.electronAPI.playlist.loadPlaylistFile(dir),
      lossDest,
    );
    const lossPlaylist = await route('#/playlist');
    await lossPlaylist.getByTestId('playlist-organizer').waitFor();
    await button(page, 'プレイリストに追加').click();
    await expect(lossPlaylist.getByTestId(/^organizer-clip-/)).toHaveCount(1);
    await (await app.browserWindow(lossPlaylist)).evaluate((w) => w.focus());
    await lossPlaylist
      .getByTestId(/^organizer-clip-/)
      .first()
      .click();
    await lossPlaylist.keyboard.press(primaryModifier + '+s');
    await expect
      .poll(async () =>
        (await read(lossFile)).items.map((i) => [
          i.timelineItemId,
          i.startTime,
          i.endTime,
        ]),
      )
      .toEqual([['L', 7, 8]]);
    await Promise.all([
      lossPlaylist.waitForEvent('close'),
      (await app.browserWindow(lossPlaylist)).evaluate((w) => w.destroy()),
    ]);
  }
  await choose(page, '対象タイムライン', '開始');
  await button(page, '割当を編集').click();
  await choose(page, '対象行', 'セットプレー');
  await review(main, button(page, value), 2);
  await button(page, '保存').click();
  await expect
    .poll(async () => (await read(copy)).layout.report.cards[0].definition.row)
    .toBe('セットプレー');
  assert.deepEqual(await read(path.join(second, 'timeline.json')), secondData);
  const legacy = path.join(root, 'Existing.stcw'),
    mixed = path.join(root, 'Existing with Report.stcw');
  const legacyDoc = {
    version: 1,
    layout: {
      id: 'original',
      name: 'Existing',
      canvasWidth: 640,
      canvasHeight: 440,
      buttons: [
        {
          id: 'record',
          type: 'action',
          name: '不要な記録',
          x: 0,
          y: 0,
          width: 140,
          height: 40,
          hotkey: 'C',
        },
      ],
    },
  };
  await fs.writeFile(legacy, JSON.stringify(legacyDoc));
  await app.evaluate(
    ({ dialog }, [file, other]) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [file],
      });
      dialog.showSaveDialog = async () => ({
        canceled: false,
        filePath: other,
      });
    },
    [legacy, mixed],
  );
  await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu().getMenuItemById('open-code-window-file').click(),
  );
  await expect(button(page, 'コード')).toHaveAttribute('aria-pressed', 'true');
  const reportMode = button(page, 'Report');
  await reportMode.hover();
  await page.getByRole('tooltip', { name: 'Report モード' }).waitFor();
  await reportMode.click();
  await button(page, '割当を編集').click();
  await button(page, '集計を追加').click();
  await page.getByText('集計する行と条件が未設定です。').waitFor();
  await button(page, '割当を閉じる').click();
  await page.keyboard.press('c');
  await page.keyboard.press('c');
  await button(page, '別名保存').click();
  await expect
    .poll(async () => {
      try {
        return (await read(mixed)).version;
      } catch (e) {
        if (e.code === 'ENOENT') return 0;
        throw e;
      }
    })
    .toBe(5);
  await expect(reportMode).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'コード').click();
  await expect(button(page, 'コード')).toHaveAttribute('aria-pressed', 'true');
  // Explicitly reopening even the same path must activate the saved report.
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, mixed);
  await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu().getMenuItemById('open-code-window-file').click(),
  );
  await expect(reportMode).toHaveAttribute('aria-pressed', 'true');
  assert.equal((await read(mixed)).layout.buttons[0].hotkey, 'C');
  assert.deepEqual(await read(legacy), legacyDoc);
  assert.deepEqual(await read(path.join(second, 'timeline.json')), secondData);
  assert.deepEqual(await fs.readFile(stock), original);
  console.log(
    'Report template: copied, selected timeline, 2/4, playback and exact saved IDs/times, 0/4 and 0/0, saved layout and remapped after cold opening another match',
  );
} finally {
  await stop();
  await fs.rm(root, { recursive: true, force: true });
}
