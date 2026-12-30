import { transferConfirmedClock } from './e2e-report-clock-transfer.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'playwright/test';
import { primaryModifier } from './e2e-platform.mjs';

const read = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
const button = (page, name) => page.getByRole('button', { name, exact: true });
const label = (name) => ({ group: 'Outcome', name });
const code = (id, name, y) => ({
  id,
  name,
  type: 'action',
  x: 1,
  y,
  width: 100,
  height: 30,
});
async function openReport(app, file) {
  await app.evaluate(({ dialog, Menu }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
    Menu.getApplicationMenu().getMenuItemById('open-code-window-file').click();
  }, file);
}
export async function verifyTeamRows({ root, first, app, page, restart }) {
  const games = [];
  const originals = new Map();
  for (const [index, teams] of [
    ['North', 'West'],
    ['East', 'North'],
  ].entries()) {
    const dir = join(root, 'Game' + index + '.stpkg');
    games.push(dir);
    await fs.cp(first, dir, { recursive: true });
    const config = await read(join(dir, '.metadata/config.json'));
    [config.team1Name, config.team2Name] = teams;
    await fs.copyFile(
      join(dir, 'videos/synthetic.mp4'),
      join(dir, 'videos/other.mp4'),
    );
    const other = structuredClone(config.angles[0]);
    other.id = 'angle-2';
    other.name = 'Other';
    other.relativePath = other.clips[0].relativePath = 'videos/other.mp4';
    other.clips[0].id = 'clip-2';
    config.angles.push(other);
    if (index === 1) {
      const third = structuredClone(other);
      third.id = 'angle-3';
      third.name = 'Close';
      third.clips[0].id = 'clip-3';
      third.relativePath = third.clips[0].relativePath = 'videos/close.mp4';
      await fs.copyFile(
        join(dir, 'videos/synthetic.mp4'),
        join(dir, third.relativePath),
      );
      config.angles.push(third);
    }
    const rows = teams.map((t) => ({
      id: t,
      name: t + ' Set',
      color: '#123456',
    }));
    const instances = [
      'Won',
      index ? 'Lost' : 'Won',
      'Lost',
      index ? 'Lost' : 'Unknown',
      'Won',
    ].map((outcome, i) => ({
      id: 'same' + i,
      startTime: i + 1,
      endTime: i + 1.75,
      actionName: i === 4 ? teams[1 - index] + ' Set' : 'North Set',
      labels: [
        label(outcome),
        { group: 'Opponent', name: i === 4 ? 'North' : teams[1 - index] },
        ...(i === 0
          ? [
              { group: 'Value', name: '0' },
              { group: 'Value', name: '3.5' },
            ]
          : []),
      ],
      memo: '',
    }));
    for (const [name, data] of Object.entries({
      '.metadata/config.json': config,
      '.metadata/package-id.json': {
        id: '1d973f13-9b38-4518-bb75-61b5c6d12a2' + index,
      },
      'timeline.json': { version: 2, rows, instances },
    })) {
      const file = join(dir, name);
      originals.set(file, JSON.stringify(data));
      await fs.writeFile(file, originals.get(file));
    }
  }
  const template = join(root, 'Reference.stcw');
  const card = (population, title) => ({
    id: population,
    title,
    width: 1,
    definition: {
      row: 'North Set',
      population,
      eligible: ['Won', 'Lost'].map(label),
      success: [label('Won')],
    },
  });
  const legacy = join(root, 'Legacy.stcw');
  const doc = {
    version: 8,
    layout: {
      id: 'by-team',
      name: 'By team',
      canvasWidth: 320,
      canvasHeight: 440,
      buttons: [
        {
          ...code('last', 'Last outcome', 80),
          type: 'inactive',
          scriptSource:
            '$events = instances where row = "North Set" limit -1,1\nshow string ($events,"Outcome")',
        },
        {
          ...code('numbers', 'Numbers', 120),
          type: 'inactive',
          scriptSource:
            '$events = instances where row = "North Set"\nshow number count ($events)',
        },
        {
          ...code('opponent', 'Rival', 160),
          type: 'inactive',
          scriptSource:
            '$events = instances where row = "North Set"\nshow unique string ($events,"Opponent",1)',
        },
        {
          ...code('values', 'Score values', 200),
          type: 'inactive',
          scriptSource: 'show number count (instances,"Value")',
        },
        { ...code('a', '${Team1}', 0), scriptIdentifier: 'name-a' },
        {
          ...code('set', 'Previous', 40),
          scriptSource: '$side = BUTTON NAME #"name-a"\nRENAME $side + " Set"',
        },
      ],
      report: { cards: [card('outcomes', 'Known'), card('row', 'Overall')] },
    },
  };
  // Preserve the original v5 -> v14 migration. Inactive buttons are first
  // represented by v8, before either template has a saved row binding.
  const original = structuredClone(doc);
  original.version = 5;
  original.layout.id = 'legacy-team';
  original.layout.name = 'Legacy team';
  original.layout.buttons = original.layout.buttons.filter(
    (b) => b.type !== 'inactive',
  );
  original.layout.report.cards[0].title = 'Legacy known';
  for (const [file, input] of [
    [legacy, original],
    [template, doc],
  ]) {
    await fs.writeFile(file, JSON.stringify(input));
    await openReport(app, file);
    await page
      .getByText(input.layout.report.cards[0].title, { exact: true })
      .first()
      .waitFor();
    await button(page, '割当を編集').click();
    const targets = page.getByRole('combobox', { name: '対象行' });
    await expect(targets).toHaveCount(2);
    for (const target of await targets.all()) {
      await target.click();
      await page
        .getByRole('option', { name: /コード参照.*Set · set$/ })
        .click();
    }
    await button(page, '割当を閉じる').click();
    await button(page, '保存').click();
    await expect.poll(async () => (await read(file)).version).toBe(14);
    assert.deepEqual(
      (await read(file)).layout.report.cards.map(
        (c) => c.definition.rowButtonId,
      ),
      ['set', 'set'],
    );
  }
  await app.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths });
  }, games);
  await button(page, '別の試合を選択（複数可）').click();
  await page.getByRole('combobox', { name: 'テンプレートのチーム1' }).click();
  await page.getByRole('option', { name: 'North', exact: true }).click();
  await button(page, '試合別の件数を比較').click();
  const output = (name) =>
    page.getByRole('region', { name, exact: true }).locator('output').first();
  await expect(output('Last outcome')).toHaveText('Unknown');
  await expect(output('Numbers')).toHaveText('2件');
  await expect(output('Rival')).toHaveText('West');
  await expect(output('Score values')).toHaveText('2件');
  const values = page.getByRole('group', { name: '試合別の条件抽出' });
  await expect(values).toContainText(/Game0.*Unknown/);
  await expect(values).toContainText(/Game1.*Lost/);
  await values
    .getByRole('combobox', { name: '試合ごとに適用する条件' })
    .click();
  await page.getByRole('option', { name: /Rival$/ }).click();
  await expect(values).toContainText(/Game0.*West/);
  await expect(values).toContainText(/Game1.*East/);
  await expect(values.locator('output')).toHaveText('根拠となる場面 8件');
  await values
    .getByRole('combobox', { name: '試合ごとに適用する条件' })
    .click();
  await page.getByRole('option', { name: /Numbers$/ }).click();
  await expect(values.locator('output')).toHaveText('根拠となる場面 2件');
  const pool = page.getByRole('group', { name: 'タイムライン別の割合' });
  await expect(pool).toContainText('合計 3/7');
  await pool.getByRole('combobox', { name: '合算する割合' }).click();
  await page.getByRole('option', { name: 'Overall' }).click();
  await expect(pool).toContainText('合計 3/8');
  await pool
    .getByRole('button', { name: /Game1.*North Set.*1\/4 の場面/ })
    .click();
  const player = page.getByRole('dialog', { name: '試合の場面を再生' });
  await expect(player.locator('video').first()).toHaveAttribute(
    'src',
    /Game1[.]stpkg.*synthetic.mp4/,
  );
  await button(player, '閉じる').click();
  await button(page, '選択した試合を検索').click();
  const find = page.getByRole('group', { name: '試合横断検索' });
  await find.getByRole('combobox', { name: '行の参照元' }).click();
  await page.getByRole('option', { name: /Set · set$/ }).click();
  await find
    .getByRole('combobox', { name: 'ラベルで絞り込み' })
    .selectOption({ label: 'Outcome / Won' });
  await expect(find).toContainText('一致 3件');
  for (const key of ['Game0', 'Game1']) {
    await find
      .getByRole('group', { name: new RegExp(key + '.*の検索結果') })
      .getByRole('checkbox')
      .first()
      .check();
  }
  await button(page, '集計対象を選択（2/2）').click();
  await button(page, '選択を適用（2件）').click();
  await expect(find.getByRole('status')).toHaveText(
    '一致 3件 · チェック済み 2件',
  );
  await expect(pool).toContainText('合計 3/8');
  const add = button(find, 'チェックした場面をPlaylistに追加');
  await expect(add).toBeDisabled();
  await find
    .getByRole('combobox', { name: /Game1.*の主映像/ })
    .selectOption('2');
  await find
    .getByRole('combobox', { name: /Game1.*の副映像/ })
    .selectOption('1');
  await expect(add).toBeEnabled();
  const out = join(root, 'Both.stpl');
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    dialog.showMessageBox = async (_w, opts) => ({
      response: opts?.buttons?.indexOf('参照として追加') ?? -1,
    });
  }, out);
  const [playlist] = await Promise.all([
    app.waitForEvent('window'),
    button(find, 'チェックした場面をPlaylistに追加').press('Enter'),
  ]);
  await expect(playlist.getByTestId(/^organizer-clip-/)).toHaveCount(2);
  await (await app.browserWindow(playlist)).evaluate((w) => w.focus());
  await playlist.waitForFunction(() => document.hasFocus());
  await playlist.keyboard.press(primaryModifier + '+s');
  const dialog = playlist.getByRole('dialog', { name: 'プレイリストを保存' });
  await dialog.getByRole('textbox').fill('Both');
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
    assert.equal(JSON.parse(item.timelineItemId).at(-1), 'same0');
    assert.deepEqual([item.startTime, item.endTime], [1, 1.75]);
    assert.match(
      item.videoSource,
      new RegExp(
        'Game' +
          index +
          '[.]stpkg.*' +
          (index ? 'close' : 'synthetic') +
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
  const replayClock = await transferConfirmedClock(app, page, root);
  const { desktop, main, reportWindow } = await restart();
  for (const [file, title] of [
    [legacy, 'Legacy known'],
    [template, 'Known'],
  ]) {
    await openReport(desktop, file);
    const reopened = await reportWindow();
    await reopened.getByText(title, { exact: true }).first().waitFor();
    if (file === template) {
      for (const name of ['Rival', 'Score values'])
        await expect(
          reopened.getByRole('region', { name, exact: true }),
        ).toBeVisible();
      await expect(
        reopened.getByRole('region', { name: 'Numbers', exact: true }),
      ).toBeVisible();
      await expect(
        reopened.getByRole('region', { name: 'Last outcome', exact: true }),
      ).toBeVisible();
    }
    await button(reopened, '割当を編集').click();
    await expect(reopened.getByRole('combobox', { name: '対象行' })).toHaveText(
      [/コード参照.*Set · set/, /コード参照.*Set · set/],
    );
    await button(reopened, '割当を閉じる').click();
  }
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
        'Game' + i + '[.]stpkg.*' + (i ? 'close' : 'synthetic') + '[.]mp4',
      ),
    );
  }
  assert.deepEqual(await load(), items);
  const replay = await desktop.browserWindow(again);
  await Promise.all([
    again.waitForEvent('close'),
    replay.evaluate((w) => w.close()),
  ]);
  await replay.dispose();
  await replayClock(desktop, main);
  for (const [file, bytes] of originals)
    assert.equal(await fs.readFile(file, 'utf8'), bytes);
  console.log(
    'Report team bindings: swapped sides, 3/7 and 3/8, two selected angles per match (from two and three), two distinct matches sharing scene ID/time, cold STCW and Playlist replay',
  );
}
