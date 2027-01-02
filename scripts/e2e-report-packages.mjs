import { withinStep } from './e2e-media-progress.mjs';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { generateVideoInput } from './macos/release-video-input.mjs';
import { fixtureH264Encoder } from './e2e-platform.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';
import {verifyReportPlaylist} from './e2e-report-playlist.mjs';
import { expect } from 'playwright/test';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

async function enterReportButton(desktop, panel, button) {
  // Wait for the select popup to finish restoring focus before moving
  // keyboard focus. Never send Enter to a closing menu or another window.
  await expect(panel.locator('[role="listbox"]')).toHaveCount(0);
  await focusShortcutWindow(desktop, panel, (check, message) => expect.poll(check,{message,timeout:5000}).toBe(true));
  await button.focus();
  await expect(button).toBeFocused();
  await expect.poll(() => button.evaluate(el => {
    if (!document.hasFocus()) return 'background';
    if (document.activeElement === el) return 'ready';
    if (document.activeElement?.getAttribute('role') === 'combobox') return 'restored-select';
    return document.activeElement === document.body ? 'body' : 'other';
  })).toBe('ready');
  await panel.keyboard.press('Enter');
}

export async function verifyReportPackages({ desktop, panel, root, saved }) {
  const main = await desktop.firstWindow();
  const paused = () =>
    main.locator('#video_0_html5_api').evaluate((v) => v.paused);
  const folder = join(root, 'season');
  await fs.mkdir(folder);
  const paths = [];
  const snapshots = [];
  for (const title of ['First', 'Second']) {
    const path = join(folder, title + '.stpkg');
    await fs.cp(join(root, 'Synthetic.stpkg'), path, { recursive: true });
    if (title === 'Second') {
      await fs.writeFile(join(path,'.metadata/package-id.json'),JSON.stringify({id:'1d973f13-9b38-4518-bb75-61b5c6d12a2d'}));
      const file = join(path, '.metadata/config.json');
      const data = JSON.parse(await fs.readFile(file, 'utf8'));
      const [primary] = data.angles;
      const [clip] = primary.clips;
      const clips = [];
      for (const start of [1, 4, 7]) {
        for (const resume of [false, true]) {
          const id = (resume ? 'resume' : 'start') + start;
          const relativePath = 'videos/' + id + '.mp4';
          const target = join(path, relativePath);
          if (start === 4) {
            generateVideoInput(ffmpegPath, [
              '-v','error','-f','lavfi','-i',
              'color=c=' + (resume ? 'lime' : 'red') + ':s=320x180:r=30:d=0.7',
              '-f','lavfi','-i','sine=frequency=' + (resume ? 880 : 440) + ':duration=0.7',
              '-c:v',fixtureH264Encoder,'-pix_fmt','yuv420p','-c:a','aac',target,
            ], { timeout: 30000, killSignal: 'SIGKILL' });
          } else {
            await fs.copyFile(join(path, clip.relativePath), target);
          }
          clips.push({
            ...clip,
            relativePath,
            id,
            timelineStartSeconds: start + (resume ? 1.3 : 0),
            durationSeconds: 0.7,
            gapBeforeSeconds: resume ? 0.6 : 1,
          });
        }
      }
      data.angles = [
        { ...primary, id: 'side', role: 'secondary', name: 'Near' },
        {
          ...primary,
          name: 'Wide',
          clips,
          relativePath: clips[0].relativePath,
        },
      ];
      data.syncData = {
        isAnalyzed: true,
        syncOffset: 2,
        angleOffsets: [0, 1.25],
      };
      await fs.writeFile(file, JSON.stringify(data));
    }
    const snapshot = JSON.stringify({
      ...saved,
      instances: saved.instances.map((scene) => ({
        ...scene,
        memo: title,
        labels:
          title === 'Second' &&
          scene.actionName === 'Scrum' &&
          scene.startTime !== 4
            ? scene.labels.filter(
                (label) => label.name !== 'Pass' && label.name !== 'Won',
              )
            : scene.labels,
      })),
    });
    await fs.writeFile(join(path, 'timeline.json'), snapshot);
    paths.push(path);
    snapshots.push(snapshot);
  }
  // Two native timelines reuse the same IDs as both working packages.
  const native = join(folder, 'Native.SCVideo');
  const stream = join(native, 'Video', 'Stream0000');
  await fs.mkdir(stream, { recursive: true });
  await fs.copyFile(
    join(paths[0], 'videos/test.mp4'),
    join(stream, 'local.mp4'),
  );
  await fs.writeFile(join(native, 'Video/video.json'), '{"id":"game"}');
  await fs.writeFile(
    join(stream, 'stream.json'),
    JSON.stringify({
      id: 'camera',
      name: 'Wide',
      segments: [{ fileName: 'local.mp4', offset: 0 }],
    }),
  );
  const originals = [];
  for (const [index, snapshot] of snapshots.entries()) {
    const doc = JSON.parse(snapshot);
    const title = index ? 'Away' : 'Home';
    const bytes = JSON.stringify({
      timeline: {
        uniqueId: title,
        rows: doc.rows.map((row, rowNum) => ({
          rowNum,
          uniqueId: row.id,
          name: row.name,
          color: '#5588aa',
          instances: doc.instances
            .filter((item) => item.actionName === row.name)
            .map((item) => ({
              uniqueId: item.id,
              startTime: item.startTime,
              endTime: item.endTime,
              notes: title,
              labels: item.labels ?? [],
            })),
        })),
      },
    });
    const file = join(native, title + '.SCTimeline');
    originals.push({ file, bytes });
    await fs.writeFile(file, bytes);
  }
  await desktop.evaluate(
    ({ dialog }, paths) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: paths,
      });
    },
    [...paths, native],
  );
  const click = (page, name) =>
    page.getByRole('button', { name, exact: true }).click();
  await click(panel, '別の試合を選択（複数可）');
  const selector = panel.getByRole('combobox', {
    name: '参照する試合とタイムライン',
  });
  await expect(selector).toContainText('First.stpkg');
  assert.equal(await paused(), true);
  await panel.getByText(/保存時点の集計です/).click();
  await panel.keyboard.press('Space');
  await withinStep(() => panel.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))),
      ),
  ));
  assert.equal(await paused(), true);
  for (const title of ['First', 'Second', 'Home', 'Away']) {
    const isNative = title === 'Home' || title === 'Away';
    const bundle = isNative ? 'Native.SCVideo' : title + '.stpkg';
    if (title !== 'First') {
      await selector.click();
      await panel
        .getByRole('option', {
          name: isNative
            ? new RegExp(title + '[.]SCTimeline')
            : /Second\.stpkg/,
        })
        .click();
    }
    const review = panel.getByRole('region', { name: 'Review', exact: true });
    const secondary = title === 'Second' || title === 'Away';
    await expect(review).toContainText(
      secondary ? '行「Scrum」 · 1件' : '行「Scrum」 · 2件',
    );
    const comparison = panel
      .getByRole('region', { name: 'Against passes', exact: true })
      .locator('output');
    await expect(comparison).toHaveText(secondary ? '1' : '3');
    await expect(comparison).toHaveCSS(
      'color',
      secondary ? 'rgb(255, 0, 0)' : 'rgb(0, 255, 0)',
    );
    await expect(
      panel.getByRole('button', { name: '割当を編集' }),
    ).toBeDisabled();
    await expect(
      review.getByRole('button', { name: 'プレイリストに追加' }).first(),
    ).toBeDisabled();
    await review
      .getByRole('button', { name: '元の場面を確認' })
      .first()
      .click();
    await expect(review).toContainText(title);
    await expect(
      review.getByRole('button', { name: 'タイムラインで選択' }),
    ).toBeDisabled();
    await review
      .getByRole('button', { name: '場面を再生', exact: true })
      .first()
      .click();
    const dialog = panel.getByRole('dialog', { name: '試合の場面を再生' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(bundle);
    await expect(dialog.locator('video')).toBeVisible();
    await expect
      .poll(() =>
        dialog
          .locator('video')
          .evaluate(
            (v, name) =>
              v.currentSrc.includes('/' + name + '/') &&
              !v.paused &&
              v.currentTime > 0,
            bundle,
          ),
      )
      .toBe(true);
    await click(dialog, '閉じる');
    await expect(dialog).toHaveCount(0);
    if (title === 'Second') {
      await review
        .getByRole('button', { name: 'この場面だけ再生' })
        .first()
        .click();
      await expect(dialog).toContainText('1/1');
      const start = Number((await dialog.innerText()).match(/(\d+)\.00〜/)[1]);
      const video = dialog.locator('video');
      await expect(video).toHaveAttribute(
        'src',
        new RegExp('/start' + start + '[.]mp4$'),
      );
      await expect(dialog.getByText(/映像なし/)).toBeVisible();
      await expect(video).toHaveAttribute(
        'src',
        new RegExp('/resume' + start + '[.]mp4$'),
      );
      await expect(video).toBeVisible();
      await expect(dialog).toContainText('再生終了');
      await click(dialog, '場面の先頭から');
      await click(dialog, '一時停止');
      await dialog.getByRole('combobox', { name: '参照アングル' }).click();
      await panel.getByRole('option', { name: /Near/ }).click();
      await expect(video).toBeVisible();
      const offset = await video.evaluate((v) =>
        v.paused ? v.currentTime : -1,
      );
      assert.ok(
        offset >= start + 1.25 && offset < start + 1.95,
        String(offset),
      );
      await click(dialog, '再生を続ける');
      await expect(dialog).toContainText('再生終了');
      await click(dialog, '閉じる');
      await expect(dialog).toHaveCount(0);
      const chart = panel.getByRole('region', {
        name: 'Pass graph',
        exact: true,
      });
      await expect(chart.locator('output')).toHaveText(['1件', '2件']);
      await click(chart, 'From set の場面を再生');
      await expect(dialog).toContainText('1/1');
      await expect(dialog).toContainText('4.00〜6.00');
      await expect(video).toHaveAttribute(
        'src',
        /Second[.]stpkg\/videos\/start4[.]mp4$/,
      );
      await click(dialog, '閉じる');
      await expect(dialog).toHaveCount(0);
      assert.equal(await paused(), true);
    }
  }
  await desktop.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async (_, options) => ({
      canceled: false, filePaths: options.properties.join() === 'openDirectory' ? [folder] : [],
    });
  }, folder);
  await click(panel, 'フォルダー直下の試合を参照');
  await expect(selector).toContainText('First.stpkg');
  await click(panel, '試合別の件数を比較');
  const table = panel.getByRole('group', {name:'試合別の場面件数'});
  await table.getByRole('combobox').click();
  await panel.getByRole('option', {name:/· Review$/}).click();
  const rows = table.getByRole('button');
  await expect(rows).toHaveCount(4);
  await expect(table).toContainText("全タイムライン合計 6件");
  await expect(rows).toHaveText([/First.*2件/, /Away.*1件/, /Home.*2件/, /Second.*1件/]);
  const conditions = panel.getByRole('group', {name:'試合別の条件抽出'});
  const chooseProgram = async (name) => {
    await conditions.getByRole('combobox').click();
    await panel.getByRole('option',{name}).click();
  };
  await chooseProgram(/· All sheets$/);
  await expect(conditions.locator('output')).toHaveText('根拠となる場面 6件');
  await chooseProgram(/· Both sheets$/);
  await expect(conditions.getByRole('alert')).toContainText('FROM');
  await expect(conditions.getByRole('button')).toHaveCount(0);
  const aggregate = panel.getByRole('group', {name:'チャートの合算'});
  await expect(aggregate).toContainText('全タイムライン合計 · From set 6件 / From phase 8件');
  await aggregate.getByRole('button', { name:/Second.*1 · From set の場面/ }).click();
  const fromChart = panel.getByRole('dialog');
  await expect(fromChart.locator('video')).toHaveAttribute('src',/Second[.]stpkg\/videos\/start4[.]mp4$/);
  await click(fromChart,'閉じる');
  await expect(fromChart).toHaveCount(0);
  await rows.nth(1).click();
  await expect(selector).toContainText('Away.SCTimeline');
  const card = panel.getByRole('region', {name:'Review', exact:true});
  await expect(card).toContainText('行「Scrum」 · 1件');
  await card.getByRole('button', {name:'場面を再生',exact:true}).first().click();
  const player = panel.getByRole('dialog', {name:'試合の場面を再生'});
  await expect(player).toContainText('Away.SCTimeline');
  await expect(player.locator('video')).toHaveAttribute('src', /Native[.]SCVideo.*local[.]mp4/);
  await click(player, '閉じる');
  await expect(player).toHaveCount(0);
  await desktop.evaluate(({dialog}) => {
    dialog.showOpenDialog = async () => ({canceled:true,filePaths:[]});
  });
  await click(panel, 'フォルダー直下の試合を参照');
  await expect(panel.getByRole('button',{name:'フォルダー直下の試合を参照'})).toBeEnabled();
  await expect(selector).toContainText('Away.SCTimeline');
  console.log('PASS folder reports: four timelines, independent counts, selected media and cancel');
  // Keep one native timeline and one working package. Both repeat event
  // identifiers, and the other timeline in the same native file is excluded.
  await click(panel,'集計対象を選択（4/4）');
  const picker=panel.getByRole('dialog',{name:'集計するタイムライン'});
  await click(picker,'すべて解除');
  await expect(picker.getByRole('button',{name:'選択を適用（0件）'})).toBeDisabled();
  for(const name of [/Away[.]SCTimeline/, /Second[.]stpkg/])
    await picker.getByRole('checkbox',{name}).check();
  await click(picker,'選択を適用（2件）');
  await expect(picker).toHaveCount(0);
  await expect(rows).toHaveText([/Away.*1件/,/Second.*1件/]);
  await expect(aggregate).toContainText('From set 2件 / From phase 4件');
  const formula=panel.getByRole('group',{name:'選択した試合の計算式'});
  await formula.getByRole('combobox').click();
  await panel.getByRole('option',{name:/· Share$/}).click();
  await expect(formula.locator('output')).toHaveText('75%');
  await chooseProgram(/· All sheets$/);
  await expect(conditions.getByRole('alert')).toContainText('FROM');
  await expect(conditions.locator('output')).toHaveCount(0);
  await chooseProgram(/· LastRow$/);
  await expect(conditions.locator('output')).toHaveText('根拠となる場面 2件');
  await chooseProgram(/· dynamic_filter$/);
  const pass=conditions.getByRole('button',{name:'Pass',exact:true});
  await enterReportButton(desktop, panel, pass);
  await expect(conditions.locator('output')).toHaveText('指定行 2回 / 2件 · 全行 8件');
  await click(conditions,'指定行の場面を連続再生');
  await expect(player).toContainText('Away.SCTimeline');
  await expect(player.locator('video')).toHaveAttribute('src', /Native[.]SCVideo.*local[.]mp4/);
  await expect(player).toContainText('Second.stpkg',{timeout:8000});
  await expect(player.locator('video')).toHaveAttribute('src',/Second[.]stpkg\/videos\/start4[.]mp4$/);
  await click(player,'閉じる');
  await expect(player).toHaveCount(0);
  await pass.click();
  await expect(conditions.locator('output')).toHaveCount(0);
  console.log('PASS scoped LIMIT, label count, unscoped SHOW, keyboard choice, source movie and toggle off');
  await click(panel, '選択した試合を検索');
  const find=panel.getByRole('group',{name:'試合横断検索'});
  await find.getByRole('textbox',{name:'行名（完全一致）'}).fill('Scrum');
  await find.getByRole('combobox',{name:'ラベルで絞り込み'}).selectOption({label:'Play / Pass'});
  await expect(find.getByRole('status')).toHaveText('一致 2件 · チェック済み 0件');
  await find.getByRole('group',{name:/Away.*の検索結果/}).getByRole('checkbox').check();
  const text=find.getByRole('textbox',{name:'行名・ラベル・ノートを検索'});
  await text.fill('Second');
  await text.press('Space');
  await expect(find.getByRole('status')).toHaveText('一致 1件 · チェック済み 1件');
  assert.equal(await paused(),true);
  await find.getByRole('checkbox').check();
  await enterReportButton(desktop, panel, find.getByRole('button',{name:'チェックした場面を連続再生'}));
  await expect(player).toContainText('Away.SCTimeline');
  await expect(player.locator('video')).toHaveAttribute('src', /Native[.]SCVideo.*local[.]mp4/);
  await expect(player).toContainText('Second.stpkg',{timeout:8000});
  await expect(player.locator('video')).toHaveAttribute('src',/Second[.]stpkg\/videos\/start4[.]mp4$/);
  await click(player,'閉じる');
  await expect(player).toHaveCount(0);
  console.log('PASS local multi-game Find: row + group/value, memo, Space suppression and retained selection across games');
  await click(panel,'集計対象を選択（2/4）');
  await click(picker,'すべて選択');
  await click(picker,'キャンセル');
  await expect(picker).toHaveCount(0);
  await expect(find.getByRole('status')).toHaveText('一致 1件 · チェック済み 2件');
  await click(panel,'集計対象を選択（2/4）');
  await click(picker,'選択を適用（2件）');
  await expect(picker).toHaveCount(0);
  await expect(find.getByRole('status')).toHaveText('一致 1件 · チェック済み 2件');
  await verifyReportPlaylist(desktop, main, panel, find, root);
  await click(panel,'試合横断検索を閉じる');
  await expect(rows).toHaveCount(2);
  await enterReportButton(desktop, panel, aggregate.getByRole('button',{name:'From set の場面を再生', exact:true}));
  await expect(player).toContainText('Away.SCTimeline');
  await expect(player.locator('video')).toHaveAttribute('src', /Native[.]SCVideo.*local[.]mp4/);
  await expect(player).toContainText('Second.stpkg',{timeout:8000});
  await expect(player.locator('video')).toHaveAttribute('src',/Second[.]stpkg\/videos\/start4[.]mp4$/);
  await click(player,'前の場面');
  await expect(player).toContainText('Away.SCTimeline');
  await click(player,'閉じる');
  await expect(player).toHaveCount(0);
  await expect(selector).toContainText('Away.SCTimeline');
  await expect(panel.getByRole('button',{name:'割当を編集'})).toBeDisabled();
  console.log('PASS chosen timelines: filtered counts, formula operands, graph key, cross-package video and back');
  for (const { file, bytes } of originals)
    assert.equal(await fs.readFile(file, 'utf8'), bytes);
  assert.deepEqual((await fs.readdir(native)).sort(), [
    'Away.SCTimeline',
    'Home.SCTimeline',
    'Video',
  ]);
  assert.equal(await paused(), true);
  await click(panel, '参照を終了');
  await panel.getByRole('button', { name: 'Report', exact: true }).click();
  await panel.keyboard.press('Space');
  await expect.poll(paused).toBe(false);
  await panel.keyboard.press('Space');
  await expect.poll(paused).toBe(true);
  for (const [index, path] of paths.entries())
    assert.equal(
      await fs.readFile(join(path, 'timeline.json'), 'utf8'),
      snapshots[index],
    );
  console.log(
    'PASS detached Reports: same IDs, isolated evidence and playback, no writes',
  );
}

// Start again after restarting the app. Only the working layout persists,
// never the permission to read another match.
export async function verifySavedFrom({desktop, panel, root}) {
  const native = join(root, 'season', 'Native.SCVideo');
  const files = ['Home','Away'].map(t => join(native, t + '.SCTimeline'));
  const bytes = await Promise.all(files.map(file => fs.readFile(file)));
  await desktop.evaluate(({dialog}, path) => {
    dialog.showOpenDialog = async () => ({canceled:false,filePaths:[path]});
  }, native);
  const button = (page,name) => page.getByRole('button',{name,exact:true});
  await expect(button(panel,'参照を終了')).toHaveCount(0);
  await button(panel,'別の試合を選択（複数可）').click();
  await button(panel,'試合別の件数を比較').click();
  const conditions = panel.getByRole('group',{name:'試合別の条件抽出'});
  await conditions.getByRole('combobox').click();
  await panel.getByRole('option',{name:/· Both sheets$/}).click();
  await expect(conditions.locator('output')).toHaveText('根拠となる場面 3件');
  const away = conditions.getByRole('button',{name:/Away.*の抽出結果 1件を再生/});
  await enterReportButton(desktop, panel, away);
  const player = panel.getByRole('dialog',{name:'試合の場面を再生'});
  await expect(player).toContainText('Away.SCTimeline');
  await expect(player.locator('video')).toHaveAttribute('src',/Native[.]SCVideo.*local[.]mp4/);
  await expect.poll(() => player.locator('video').evaluate(v => !v.paused && v.currentTime >= 4)).toBe(true);
  await button(player,'閉じる').click();
  await conditions.getByRole('combobox').click();
  await panel.getByRole('option',{name:/· Paired sheets$/}).click();
  await expect(conditions.locator('output')).toHaveText('根拠となる場面 3件');
  await conditions.getByRole('button',{name:/Home.*の抽出結果 2件を再生/}).click();
  await expect(player).toContainText('Home.SCTimeline');
  await expect(player.locator('video')).toHaveAttribute('src',/Native[.]SCVideo.*local[.]mp4/);
  await expect.poll(() => player.locator('video').evaluate(v => !v.paused && v.currentTime >= 4 && v.currentTime < 6)).toBe(true);
  await button(player,'閉じる').click();
  await button(panel,'参照を終了').click();
  for (const [i,file] of files.entries()) assert.deepEqual(await fs.readFile(file), bytes[i]);
  console.log('PASS restored FROM: re-authorized two native timelines and played the selected source without edits');
}
