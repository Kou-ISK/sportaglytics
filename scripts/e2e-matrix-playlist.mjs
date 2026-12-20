import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { expect } from 'playwright/test';
import { primaryModifier } from './e2e-platform.mjs';

export async function verifyMatrixPlaylist({
  app,
  main,
  analysis,
  route,
  work,
  instances,
}) {
  // Earlier document-identity cases leave saved synthetic windows open.
  // Exercise this independent delivery with exactly one destination.
  for (const page of app
    .windows()
    .filter((page) => new URL(page.url()).hash === '#/playlist')) {
    await Promise.all([
      page.waitForEvent('close'),
      (await app.browserWindow(page)).evaluate((win) => win.destroy()),
    ]);
  }
  await analysis.getByRole('button', { name: '軸設定を変更' }).click();
  await analysis.locator('[id="行軸-type-select"]').click();
  await analysis
    .getByRole('option', { name: 'アクション', exact: true })
    .click();
  await analysis.keyboard.press('Escape');
  const lineout = (item) => item.actionName === 'Red / Lineout 1';
  const success = (item) =>
    item.labels.some(
      (label) => label.group === '結果' && label.name === '成功',
    );
  for (const [kind, target, expected] of [
    [
      'cell',
      /Lineout 1.*成功、10件を再生$/,
      instances.filter((item) => lineout(item) && success(item)),
    ],
    ['row', /Lineout 1、行の映像を再生$/, instances.filter(lineout)],
    ['column', /成功、列の映像を再生$/, instances.filter(success)],
  ]) {
    assert.ok(expected.length > 0);
    await verifyDestination({
      app,
      main,
      analysis,
      route,
      work,
      kind,
      target,
      expected,
    });
  }
}

async function verifyDestination({
  app,
  main,
  analysis,
  route,
  work,
  kind,
  target,
  expected,
}) {
  const destination = path.join(work, 'Matrix-' + kind + '.stpl');
  const documentPath = path.join(destination, 'playlist.json');
  await fs.mkdir(destination);
  await fs.writeFile(
    documentPath,
    JSON.stringify({
      id: 'matrix-' + kind,
      name: 'Matrix lineouts',
      type: 'reference',
      createdAt: 1,
      updatedAt: 1,
      schemaVersion: 2,
      rows: [],
      items: [],
    }),
  );
  await main.evaluate(
    (folder) => window.electronAPI.playlist.loadPlaylistFile(folder),
    destination,
  );
  const playlist = await route('#/playlist');
  await playlist.getByTestId('playlist-organizer').waitFor();

  const button = analysis.getByRole('button', { name: target });
  await main.evaluate(() => {
    window.__stopMatrixReview = window.electronAPI.analysis.onReviewInstances(
      (ids) => {
        window.__matrixReview = ids;
      },
    );
  });
  try {
    await button.dblclick();
    await main
      .getByText('映像レビュー 1 / ' + expected.length, { exact: true })
      .waitFor();
    const received = await main.evaluate(() => window.__matrixReview);
    assert.deepEqual(
      [...received].sort(),
      expected.map((item) => item.id).sort(),
    );
    const first = expected.find((item) => item.id === received[0]);
    await main.waitForFunction(
      ([start, end]) => {
        const video = document.querySelector('#video_0 video');
        return (
          video &&
          !video.paused &&
          video.videoWidth > 0 &&
          video.currentTime >= start &&
          video.currentTime < end
        );
      },
      [first.startTime, first.endTime],
    );
    await main.getByRole('button', { name: 'レビューを終了' }).click();
  } finally {
    await main.evaluate(() => {
      window.__stopMatrixReview();
      delete window.__stopMatrixReview;
      delete window.__matrixReview;
    });
  }
  await button.click();
  await analysis.getByRole('button', { name: '場面一覧' }).click();
  const detail = analysis.getByRole('dialog');
  await detail
    .getByText(new RegExp('^件数: ' + expected.length + '件 ・'))
    .waitFor();
  await detail
    .getByRole('button', { name: '該当映像でプレイリスト作成' })
    .click();
  await expect(
    playlist.locator('[data-testid^="organizer-clip-"]'),
  ).toHaveCount(expected.length);
  await (await app.browserWindow(playlist)).evaluate((win) => win.focus());
  await playlist
    .getByTestId(/^organizer-clip-/)
    .first()
    .click();
  await playlist.keyboard.press(primaryModifier + '+s');
  const sorted = (rows) => rows.sort((a, b) => a[0].localeCompare(b[0]));
  const savedClips = async () => {
    const doc = JSON.parse(await fs.readFile(documentPath, 'utf8'));
    return sorted(
      doc.items.map((item) => [
        item.timelineItemId,
        item.startTime,
        item.endTime,
        item.note,
      ]),
    );
  };
  await expect
    .poll(savedClips)
    .toEqual(
      sorted(expected.map((item) => [item.id, item.startTime, item.endTime, item.memo])),
    );
  await Promise.all([
    playlist.waitForEvent('close'),
    (await app.browserWindow(playlist)).evaluate((win) => win.destroy()),
  ]);
  await analysis.keyboard.press('Escape');
  console.log(
    'Matrix ' +
      kind +
      ': saved ' +
      expected.length +
      ' exact clip IDs and ranges',
  );
}
