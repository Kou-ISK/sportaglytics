import { fixtureH264Encoder } from './e2e-platform.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';
import { generateVideoInput } from './macos/release-video-input.mjs';
import {
  saveReportPair,
  fromReadout,
  cancelFromChart,
} from './e2e-report-evidence.mjs';
import { transferConfirmedClock } from './e2e-report-clock-transfer.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'playwright/test';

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
      config.angles.push(third);
      // Only view 3 has a clock offset. A missing +0.25s leaves a red lead-in.
      for (const [i, filter] of [
        'color=red:s=320x180:r=24:d=20',
        'color=lime:s=320x180:r=24:d=20',
        "color=blue:s=320x180:r=24:d=20,drawbox=w=iw:h=ih:c=red:t=fill:enable='lt(t,1.25)'",
      ].entries()) {
        const relative = ['videos/synthetic.mp4','videos/other.mp4','videos/close.mp4'][i];
        assert.equal(config.angles[i].relativePath, relative);
        if (i < 2) await fs.unlink(join(dir, relative));
        generateVideoInput(ffmpegPath, [
          '-v','error','-f','lavfi','-i',filter,'-c:v',fixtureH264Encoder,
          '-pix_fmt','yuv420p',join(dir,relative),
        ],{timeout:15000,killSignal:'SIGKILL'});
      }
      config.syncData = { isAnalyzed:true,syncOffset:0,angleOffsets:[0,0,0.25] };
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
      startTime: index === 1 && i === 2 ? 2.875 : i + 1,
      endTime: i + 1.75,
      actionName: i === 4 ? teams[1 - index] + ' Set' : 'North Set',
      labels: [
        label(outcome),
        ...(i === 1 ? [{ group: 'Points', name: index ? '23' : '14' }] : []),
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
      canvasHeight: 520,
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
        {
          ...code('sample', 'Second score', 240),
          type: 'inactive',
          scriptSource: '$events = instances where row = "North Set"\nshow number ($events, 2)',
        },
        {
          ...code('period', 'Second interval', 280),
          type: 'inactive',
          scriptSource: '$events = instances where row = "North Set" and start time >= 00:00:02 limit 1\n$score = NUMBER($events)\nSHOW $score',
        },
        {
          ...code('result', 'Won points', 320),
          type: 'inactive',
          scriptSource: '$wins = "Outcome":"Won" where row = "North Set"\nSHOW NUMBER COUNT($wins, "Points")',
        },
        {
          ...code('phaseOutcome', 'First result after start', 360),
          type: 'inactive',
          scriptSource: '$phase = instances where row = "North Set" and start time > 1 limit 1\nSHOW STRING($phase,"Outcome")',
        },
        {
          ...code('recent', 'Recent seconds', 400),
          type: 'inactive',
          scriptSource: '$events = instances where row = "North Set" and start time > 1 limit -2,2\nshow length $events',
        },
        {
          ...code('after', 'Recent count', 440),
          type: 'inactive',
          scriptSource: 'SHOW COUNT INSTANCES WHERE ROW = "North Set" AND START TIME >= 00:00:03 LIMIT 3',
        },
        {
          ...code('top', 'Top row points', 480),
          type: 'inactive',
          scriptSource: '$top = instances where row = 1 limit 2\nshow number count ($top,"Points")',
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
  await expect(output('Numbers')).toHaveText('3件');
  await expect(output('Second score')).toHaveText('14');
  await expect(output('Recent seconds')).toHaveText('1.5 秒');
  await expect(output('Top row points')).toHaveText('1件');
  await expect(output('Recent count')).toHaveText('2件');
  await expect(output('Second interval')).toHaveText('14');
  await expect(output('Won points')).toHaveText('1件');
  await expect(output('First result after start')).toHaveText('Won');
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
  await expect(values.locator('output')).toHaveText('根拠となる場面 4件');
  await values.getByRole('combobox', { name: '試合ごとに適用する条件' }).click();
  await page.getByRole('option', { name: /Second score$/ }).click();
  await expect(values).toContainText(/Game0.*14/);
  await expect(values).toContainText(/Game1.*23/);
  await expect(values.locator('output')).toHaveText('根拠となる場面 2件');
  for (const [name, firstValue, nextValue] of [
    ['Top row points','1件','0件'],
    ['Recent seconds','1.5 秒','1.625 秒'],
    ['Recent count','2件','1件'],
    ['Won points','1件','0件'],
    ['First result after start','Won','Lost'],
    ['Second interval','14','23'],
  ]) {
    await values.getByRole('combobox', { name: '試合ごとに適用する条件' }).click();
    await page.getByRole('option', { name: new RegExp(name+'$') }).click();
    await expect(values.getByText('1 · Game0.stpkg / Timeline · ' + firstValue, {exact:true})).toBeVisible();
    await expect(values.getByText('2 · Game1.stpkg / Timeline · ' + nextValue, {exact:true})).toBeVisible();
  }
  await expect(values.locator('output')).toHaveText('根拠となる場面 2件');
  // Text updates before MUI finishes restoring focus from the last list.
  // Enter must land on the requested match, never another menu option.
  await expect(page.locator('[role="listbox"]')).toHaveCount(0);
  const playMatch = values.getByRole('button', {name:/Game1.*の抽出結果 1件を再生/});
  await playMatch.focus();
  await expect(playMatch).toBeFocused();
  await page.keyboard.press('Enter');
  const single = page.getByRole('dialog',{name:'試合の場面を再生'});
  await expect(single.locator('video').first()).toHaveAttribute('src', /Game1[.]stpkg.*synthetic.mp4/);
  await expect(single).toContainText('2.00〜2.75 秒');
  await button(single,'閉じる').click();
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
  await cancelFromChart(app, page, player);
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
  const replayFind = await saveReportPair(app, add, root, 'Both');
  const parallel = find.getByRole('checkbox',{name:'全視点を1場面として同期再生'});
  await parallel.check();
  const replayParallel=await saveReportPair(app,add,root,'Parallel',0,true);
  await parallel.uncheck();
  const replaySample = await fromReadout(app, page, values, root, 1);
  await values.getByRole('combobox', { name: '試合ごとに適用する条件' }).click();
  await page.getByRole('option', { name: /Score values$/ }).click();
  await expect(values.locator('output')).toHaveText('根拠となる場面 2件');
  await expect(values).toContainText('数値ラベルの延べ件数 4件');
  const replayReadout = await fromReadout(app, page, values, root);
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
      for (const name of ['Rival', 'Score values', 'Second score', 'Won points', 'Second interval', 'First result after start', 'Recent count', 'Recent seconds', 'Top row points'])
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
  await replayFind(desktop, main);
  await replayReadout(desktop, main);
  await replaySample(desktop, main);
  await replayParallel(desktop,main);
  console.log('PASS synchronized three-camera reference, one scene and cold comparison');
  console.log('PASS NUMBER: same second scene in two games, distinct numeric values, source angles and cold Playlist playback');
  console.log(
    'PASS Report to Playlist: chart cancellation, readout evidence with same IDs across games, selected angles and cold replay',
  );
  await replayClock(desktop, main);
  for (const [file, bytes] of originals)
    assert.equal(await fs.readFile(file, 'utf8'), bytes);
  console.log(
    'Report team bindings: swapped sides, 3/7 and 3/8, two selected angles per match (from two and three), two distinct matches sharing scene ID/time, cold STCW and Playlist replay',
  );
}
