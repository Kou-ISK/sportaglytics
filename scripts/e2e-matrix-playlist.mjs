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
  const destination = path.join(work, 'Matrix lineouts.stpl');
  const documentPath = path.join(destination, 'playlist.json');
  await fs.mkdir(destination);
  await fs.writeFile(
    documentPath,
    JSON.stringify({
      id: 'matrix-lineouts',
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

  await analysis.getByRole('button', { name: '軸設定を変更' }).click();
  await analysis.locator('[id="行軸-type-select"]').click();
  await analysis
    .getByRole('option', { name: 'アクション', exact: true })
    .click();
  await analysis.keyboard.press('Escape');
  const cell = analysis.getByRole('button', {
    name: /Lineout 1.*成功、10件を再生$/,
  });
  await cell.click();
  await analysis.getByRole('button', { name: '場面一覧' }).click();
  const detail = analysis.getByRole('dialog');
  await detail.getByText(/件数: 10件/).waitFor();
  await detail
    .getByRole('button', { name: '該当映像でプレイリスト作成' })
    .click();
  await expect(
    playlist.locator('[data-testid^="organizer-clip-"]'),
  ).toHaveCount(10);
  await (await app.browserWindow(playlist)).evaluate((win) => win.focus());
  await playlist.getByTestId(/^organizer-clip-/).first().click();
  await playlist.keyboard.press(primaryModifier + '+s');
  const expected = instances.filter(
    (item) =>
      item.actionName === 'Red / Lineout 1' &&
      item.labels.some(
        (label) => label.group === '結果' && label.name === '成功',
      ),
  );
  assert.equal(expected.length, 10);
  const sorted = (rows) => rows.sort((a, b) => a[0].localeCompare(b[0]));
  const savedClips = async () => {
    const doc = JSON.parse(await fs.readFile(documentPath, 'utf8'));
    return sorted(
      doc.items.map((item) => [
        item.timelineItemId,
        item.startTime,
        item.endTime,
      ]),
    );
  };
  await expect
    .poll(savedClips)
    .toEqual(
      sorted(expected.map((item) => [item.id, item.startTime, item.endTime])),
    );
  await Promise.all([
    playlist.waitForEvent('close'),
    (await app.browserWindow(playlist)).evaluate((win) => win.destroy()),
  ]);
  await analysis.keyboard.press('Escape');
  console.log(
    'Matrix: selected lineout cell saved ten matching IDs and original clip ranges',
  );
}
