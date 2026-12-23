import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { expect } from 'playwright/test';

export async function verifySelectedTimelineExport(
  app,
  page,
  output,
  expected,
) {
  const windowId = await (await app.browserWindow(page)).evaluate((w) => w.id);
  await app.evaluate(
    ({ BrowserWindow, Menu, dialog }, { windowId, output }) => {
      const file = Menu.getApplicationMenu().items.find((item) =>
        item.submenu?.items.some((child) => child.label === 'エクスポート'),
      );
      const exports = file?.submenu.items.find(
        (item) => item.label === 'エクスポート',
      );
      const item = exports?.submenu.items.find(
        (entry) => entry.label === 'SCTimeline（JSON）',
      );
      if (!item) throw Error('SCTimeline export menu missing');
      const original = dialog.showSaveDialog;
      dialog.showSaveDialog = async (_window, options) => {
        dialog.showSaveDialog = original;
        if (options.defaultPath !== 'timeline.SCTimeline')
          throw Error('Wrong export dialog');
        return { canceled: false, filePath: output };
      };
      item.click(item, BrowserWindow.fromId(windowId));
    },
    { windowId, output },
  );
  await expect
    .poll(async () =>
      fs.stat(output).then(
        () => true,
        () => false,
      ),
    )
    .toBe(true);
  const { timeline } = JSON.parse(await fs.readFile(output, 'utf8'));
  assert.deepEqual(
    timeline.rows.map((row) => ({
      id: row.uniqueId,
      name: row.name,
      color: row.color,
      order: row.rowNum,
      clips: row.instances.map((clip) => ({
        id: clip.uniqueId,
        startTime: clip.startTime,
        endTime: clip.endTime,
        memo: clip.notes,
        labels: clip.labels,
      })),
    })),
    expected.rows.map((row, i) => ({
      ...row,
      order: i + 1,
      clips: expected.instances
        .filter((clip) => clip.actionName === row.name)
        .map(({ id, startTime, endTime, memo, labels }) => ({
          id,
          startTime,
          endTime,
          memo,
          labels: labels.map((label) => ({
            ...label,
            group: label.group ?? '',
          })),
        })),
    })),
  );
}

export async function reopenTimelineExport(
  app,
  file,
  movie,
  directory,
  expected,
) {
  const bytes = await fs.readFile(file);
  const home = await app.firstWindow();
  await app.evaluate(
    ({ dialog }, picks) => {
      dialog.showOpenDialog = async () => {
        const chosen = picks.shift();
        if (!chosen) throw Error('Unexpected standalone import picker');
        return { canceled: false, filePaths: [chosen] };
      };
    },
    [file, movie, directory],
  );
  await home
    .getByRole('button', { name: 'Sportscodeデータから作成', exact: true })
    .click();
  const dialog = home.getByRole('dialog');
  await dialog
    .getByRole('button', { name: 'タイムラインファイルを選択' })
    .click();
  await dialog
    .getByText(
      expected.rows.length + '行 / ' + expected.instances.length + '場面',
      { exact: false },
    )
    .waitFor();
  await dialog.getByRole('button', { name: '対応する映像を選択' }).click();
  await dialog.getByRole('checkbox', { name: /対応する元映像/ }).check();
  await dialog.getByRole('button', { name: '保存先を選んで作成' }).click();
  await dialog.waitFor({ state: 'hidden' });
  const target = path.join(
    directory,
    path.basename(file, '.SCTimeline') + '.stpkg',
    'timeline.json',
  );
  assert.deepEqual(JSON.parse(await fs.readFile(target, 'utf8')), expected);
  await home.waitForFunction(
    () => document.querySelector('#video_0 video')?.videoWidth > 0,
  );
  assert.deepEqual(await fs.readFile(file), bytes);
  console.log(
    'Exported SCTimeline: reimported the actual file through the new-project chooser, retained the empty row, exact labeled clips and intervals; decoded the selected movie.',
  );
}

export async function verifyTimelineReplacement(
  app,
  page,
  input,
  savedPath,
  before,
) {
  const original = await fs.readFile(input);
  const imported = JSON.parse(original);
  const clip = imported.timeline.rows[0].instances[0];
  const filePath = path.join(path.dirname(input), 'Review.SCTimeline');
  const load = async () => {
    await fs.writeFile(filePath, JSON.stringify(imported));
    await importIntoActiveTimeline(app, page, filePath);
  };
  clip.labels = [{ name: 'Left', group: 3 }];
  await load();
  await page
    .getByText(/インポートに失敗しました/)
    .first()
    .waitFor({ timeout: 5000 });
  const read = async () => JSON.parse(await fs.readFile(savedPath, 'utf8'));
  assert.deepEqual(await read(), before);
  clip.labels = [{ name: 'Left' }, { name: 'Left', group: 'Zone' }];
  clip.notes = 'Review memo';
  // Restore the raw ID shared by the two original documents.
  clip.uniqueId = 'instance';
  await load();
  const expected = structuredClone(before);
  const target = expected.timelines.find((t) => t.name === expected.active)
    .document.instances[0];
  target.labels = clip.labels;
  target.memo = clip.notes;
  assert.equal(
    target.id,
    'st-multi:' + JSON.stringify([before.active, clip.uniqueId]),
  );
  await expect.poll(read).toEqual(expected);
  assert.deepEqual(await fs.readFile(input), original);
  console.log(
    'PASS File import: invalid label rejected, valid memo and labels saved on selected timeline only',
  );
  return expected;
}

async function importIntoActiveTimeline(app, page, filePath) {
  const windowId = await (await app.browserWindow(page)).evaluate((w) => w.id);
  await app.evaluate(
    ({ BrowserWindow, Menu, dialog }, { filePath, windowId }) => {
      const submenu = Menu.getApplicationMenu()
        .items.flatMap((item) => item.submenu?.items ?? [])
        .find((item) => item.label === 'インポート')?.submenu;
      const action = submenu?.items.find(
        (item) => item.label === 'SCTimeline（JSON）',
      );
      if (!action) throw Error('Missing SCTimeline import');
      const previous = dialog.showOpenDialog;
      dialog.showOpenDialog = async () => {
        dialog.showOpenDialog = previous;
        return { canceled: false, filePaths: [filePath] };
      };
      action.click(action, BrowserWindow.fromId(windowId));
    },
    { filePath, windowId },
  );
}

export async function verifyRawTimelineReimport(
  app,
  page,
  file,
  savedPath,
  expected,
) {
  await importIntoActiveTimeline(app, page, file);
  await expect
    .poll(async () => JSON.parse(await fs.readFile(savedPath, 'utf8')))
    .toEqual(expected);
  console.log(
    'PASS reimport from untouched sibling-ID fixture: both original scoped IDs preserved',
  );
}
