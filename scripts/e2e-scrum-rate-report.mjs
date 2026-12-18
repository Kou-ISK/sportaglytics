import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { writeSync } from 'node:fs';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { isStableScrumMenu } from './scrum-menu-readiness.mjs';
import { scrumFailure } from './macos/scrum-report-checkpoint.mjs';
import path from 'node:path';
import { expect } from 'playwright/test';
import { primaryModifier } from './e2e-platform.mjs';

export async function verifyScrumReport(options) {
  let stage = 'initial-focus';
  try {
    await runScrumReport(options, (next) => { stage = next; });
  } catch (error) {
    try {
      const detail = scrumFailure(stage, error);
      if (detail && process.argv.includes('--report-scrum-phases')) writeSync(3, detail + '\n');
      else if (detail) console.error(detail);
    } catch {
      // Missing diagnostics must never mask the original assertion.
    }
    throw error;
  }
}

async function runScrumReport({
  app,
  analysis,
  main,
  route,
  work,
  instances,
}, mark) {
  const focus = (page) =>
    focusShortcutWindow(app, page, (ready) => expect.poll(ready).toBe(true));
  const choose = async (field, values) => {
    const select = analysis.getByRole('combobox', { name: field, exact: true });
    const ownerLabel = await select.getAttribute('aria-labelledby');
    assert.ok(ownerLabel, 'Expected a named report selector');
    await select.click();
    const menu = analysis.getByRole('listbox', { name: field, exact: true });
    await menu.waitFor();
    for (const name of values) {
      // A cancelled animation may have a successor on a replacement portal.
      // Observe readiness only. Each option still receives one ordinary click.
      await expect.poll(() => menu.evaluateAll(isStableScrumMenu, ownerLabel)).toBe(true);
      await menu.getByRole('option', { name, exact: true }).click();
    }
    if (values.length > 1) await analysis.keyboard.press('Escape');
    await expect(select).toHaveAttribute('aria-expanded', 'false');
    await expect(analysis.locator('[role="listbox"]')).toHaveCount(0);
    if (values.length === 1) await expect(select).toHaveText(values[0]);
  };
  const row = (number) => choose('集計する行', [`Red / Scrum ${number}`]);
  // The preceding Lineout check leaves a different, five-clip playlist in front.
  if (!process.argv.includes('--report-scrum-phases')) {
    console.log('Scrum Analysis focused on entry:', await analysis.evaluate(() => document.hasFocus()));
  }
  await focus(analysis);
  await analysis.getByRole('tab', { name: '成功率レポート', selected: true }).waitFor();
  await expect(analysis.locator('[role="listbox"]')).toHaveCount(0);
  mark('row-one');
  await row(1);
  mark('range');
  await choose('分母の範囲', ['指定した結果の場面']);
  const outcomes = ['勝ち', '相手反則', '負け', '自チーム反則'].map(
    (name) => 'スクラム結果 / ' + name,
  );
  mark('outcomes');
  await choose('分母に含める結果（いずれか）', outcomes);
  mark('success');
  await choose('成功とする結果（いずれか）', outcomes.slice(0, 2));
  mark('rate');
  await analysis
    .getByText('成功率 50%（2 / 4場面）', { exact: true })
    .waitFor();
  const expected = instances.filter(
    (entry) =>
      entry.actionName === 'Red / Scrum 1' &&
      entry.labels.some(
        (label) =>
          label.group === 'スクラム結果' &&
          ['勝ち', '相手反則'].includes(label.name),
      ),
  );
  assert.equal(expected.length, 2);
  mark('review-start');
  await main.evaluate(() => {
    window.__stopScrumReview = window.electronAPI.analysis.onReviewInstances(
      (ids) => {
        window.__scrumReview = ids;
      },
    );
  });
  try {
    await analysis.getByRole('button', { name: '該当クリップを再生' }).click();
    mark('review-playback');
    await main.getByText('映像レビュー 1 / 2', { exact: true }).waitFor();
    await main.waitForFunction(() => {
      const video = document.querySelector('#video_0 video');
      return (
        window.__scrumReview?.length === 2 &&
        video &&
        !video.paused &&
        video.videoWidth > 0
      );
    });
    mark('review-ids');
    assert.deepEqual(
      (await main.evaluate(() => window.__scrumReview)).sort(),
      expected.map((x) => x.id).sort(),
    );
    mark('review-exit');
    await focus(main);
    await main.getByRole('button', { name: 'レビューを終了' }).click();
    await expect(main.getByRole('button', { name: 'レビューを終了' })).toBeHidden();
    mark('review-cleanup');
  } finally {
    await main.evaluate(() => {
      window.__stopScrumReview();
      delete window.__stopScrumReview;
      delete window.__scrumReview;
    });
  }
  mark('playlist-close');
  for (const page of app
    .windows()
    .filter((page) => new URL(page.url()).hash === '#/playlist')) {
    await Promise.all([
      page.waitForEvent('close'),
      (await app.browserWindow(page)).evaluate((win) => win.destroy()),
    ]);
  }
  mark('playlist-create');
  const folder = path.join(work, 'Scrum outcomes.stpl');
  const file = path.join(folder, 'playlist.json');
  await fs.mkdir(folder);
  await fs.writeFile(
    file,
    JSON.stringify({
      id: 'scrum-wins',
      name: 'Scrum outcomes',
      schemaVersion: 2,
      type: 'reference',
      rows: [],
      items: [],
      createdAt: 1,
      updatedAt: 1,
    }),
  );
  mark('playlist-load');
  await main.evaluate(
    (folder) => window.electronAPI.playlist.loadPlaylistFile(folder),
    folder,
  );
  mark('playlist-ready');
  const playlist = await route('#/playlist');
  await playlist.getByTestId('playlist-organizer').waitFor();
  await playlist.getByTitle('Scrum outcomes', { exact: true }).waitFor();
  const clips = playlist.getByTestId(/^organizer-clip-/);
  await expect(clips).toHaveCount(0);
  mark('add-focus');
  await focus(analysis);
  mark('add-clips');
  await analysis
    .getByRole('button', { name: '該当クリップをプレイリストに追加' })
    .click();
  await expect(clips).toHaveCount(2);
  mark('playlist-focus');
  await focus(playlist);
  mark('select-clip');
  await clips.first().click();
  await expect(clips.first()).toBeFocused();
  mark('save');
  await playlist.keyboard.press(primaryModifier + '+s');
  mark('saved-clips');
  const sorted = (rows) => rows.sort((a, b) => a[0].localeCompare(b[0]));
  await expect
    .poll(async () =>
      sorted(
        JSON.parse(await fs.readFile(file, 'utf8')).items.map((x) => [
          x.timelineItemId,
          x.startTime,
          x.endTime,
        ]),
      ),
    )
    .toEqual(sorted(expected.map((x) => [x.id, x.startTime, x.endTime])));
  // Playlist Save leaves the playlist in front on macOS.
  mark('return-focus');
  await focus(analysis);
  mark('row-two');
  await row(2);
  mark('zero-rate');
  await analysis.getByText('成功率 0%（0 / 4場面）', { exact: true }).waitFor();
  await expect(
    analysis.getByRole('button', { name: '該当クリップを再生' }),
  ).toBeDisabled();
  mark('row-three');
  await row(3);
  mark('no-scenes');
  await analysis
    .getByText('対象となる場面はありません（分母0件）。', { exact: true })
    .waitFor();
  await expect(
    analysis.getByRole('button', { name: '該当クリップをプレイリストに追加' }),
  ).toBeDisabled();
  console.log(
    'Scrum report: 2/4 of 10 scenes, identical two review and saved playlist IDs, 0/4 and no eligible scenes passed.',
  );
}
