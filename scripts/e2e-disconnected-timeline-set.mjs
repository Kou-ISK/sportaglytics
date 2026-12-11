import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { expect } from 'playwright/test';

export async function verifyDisconnectedTimelineSet({
  app,
  main,
  bundle,
  active,
  alternate,
  destination,
  sourceMovie,
  alternateMovie,
  openCopy,
  quit,
  getTimeline,
}) {
  const chosenName = path.basename(active);
  const otherName = path.basename(alternate);
  const sourceBytes = await Promise.all(
    [active, alternate].map((file) => fs.readFile(file)),
  );
  const chosenBytes = await fs.readFile(sourceMovie);
  const otherBytes = await fs.readFile(alternateMovie);
  assert.equal(path.basename(sourceMovie), path.basename(alternateMovie));
  assert.notDeepEqual(chosenBytes, otherBytes);
  // Only the native pickers are replaced. Both movies have the same basename and duration.
  await app.evaluate(
    ({ dialog }, paths) => {
      const picks = [
        paths.bundle,
        paths.active,
        null,
        paths.sourceMovie,
        paths.destination,
      ];
      dialog.showOpenDialog = async () => {
        if (!picks.length) throw Error('Unexpected picker');
        const file = picks.shift();
        return { canceled: !file, filePaths: file ? [file] : [] };
      };
      dialog.showMessageBox = async (_parent, options) => {
        const accept = options.buttons?.indexOf('タイムラインと別の映像を使う');
        if (accept === undefined || accept < 0)
          throw Error('Unexpected prompt');
        return { response: accept };
      };
    },
    { bundle, active, sourceMovie, destination },
  );
  await main
    .getByRole('button', { name: 'Sportscodeデータから作成', exact: true })
    .click();
  const dialog = main.getByRole('dialog');
  await dialog
    .getByRole('button', { name: 'Sportscodeパッケージを選択' })
    .click();
  const keep = dialog.getByRole('checkbox', { name: /すべてのタイムライン/ });
  await expect(keep).not.toBeChecked();
  await keep.check();
  const selectMovie = dialog.getByRole('button', {
    name: '対応する映像を選択',
  });
  await selectMovie.click();
  const create = dialog.getByRole('button', { name: '保存先を選んで作成' });
  await expect(create).toBeDisabled();
  await dialog.getByText('映像未選択', { exact: true }).waitFor();
  const target = path.join(
    destination,
    path.basename(bundle, '.SCVideo') + '.stpkg',
  );
  await assert.rejects(fs.stat(target), { code: 'ENOENT' });
  await selectMovie.click();
  await dialog.getByRole('checkbox', { name: /対応する元映像/ }).check();
  await create.click();
  await dialog.waitFor({ state: 'hidden' });
  const timelinePath = path.join(target, 'timeline.json');
  const document = async () =>
    JSON.parse(await fs.readFile(timelinePath, 'utf8'));
  const saved = await document();
  assert.equal(saved.version, 3);
  assert.equal(saved.active, chosenName);
  assert.deepEqual(
    saved.timelines.map((t) => t.name).sort(),
    [chosenName, otherName].sort(),
  );
  for (const entry of saved.timelines) {
    const raw = JSON.parse(sourceBytes[entry.name === chosenName ? 0 : 1]);
    const row = raw.timeline.rows[0];
    const instance = row.instances[0];
    assert.deepEqual(entry.document.rows, [
      { id: row.uniqueId, name: row.name, color: row.color },
    ]);
    assert.deepEqual(entry.document.instances, [
      {
        id: 'st-multi:' + JSON.stringify([entry.name, instance.uniqueId]),
        actionName: row.name,
        startTime: instance.startTime,
        endTime: instance.endTime,
        memo: instance.notes,
        labels: instance.labels,
      },
    ]);
  }
  const metadata = JSON.parse(
    await fs.readFile(path.join(target, '.metadata', 'config.json'), 'utf8'),
  );
  const copied = path.join(target, metadata.tightViewPath);
  assert.deepEqual(await fs.readFile(copied), chosenBytes);
  await (await getTimeline())
    .getByRole('button', { name: 'Lineout 行', exact: true })
    .waitFor();
  await main.getByRole('combobox', { name: '表示するタイムライン' }).click();
  await main.getByRole('option', { name: otherName, exact: true }).click();
  await (await getTimeline())
    .getByRole('button', { name: 'Scrum 行', exact: true })
    .waitFor();
  await expect.poll(async () => (await document()).active).toBe(otherName);
  await quit();
  const moved = sourceMovie + '.offline';
  await fs.rename(sourceMovie, moved);
  try {
    const reopened = await openCopy(target);
    await (await getTimeline())
      .getByRole('button', { name: 'Scrum 行', exact: true })
      .waitFor();
    await reopened
      .getByRole('combobox', { name: '表示するタイムライン' })
      .filter({ hasText: otherName })
      .waitFor();
    await reopened.getByRole('button', { name: '再生', exact: true }).click();
    await reopened.waitForFunction(() => {
      const v = document.querySelector('#video_0 video');
      return v && !v.paused && v.videoWidth > 0 && v.currentTime > 0.25;
    });
    assert.deepEqual((await document()).timelines, saved.timelines);
    await quit();
  } finally {
    await fs.rename(moved, sourceMovie);
  }
  assert.deepEqual(
    await Promise.all([active, alternate].map((file) => fs.readFile(file))),
    sourceBytes,
  );
  assert.deepEqual(await fs.readFile(sourceMovie), chosenBytes);
  assert.deepEqual(await fs.readFile(alternateMovie), otherBytes);
  console.log(
    'Disconnected SCVideo: canceled picker, two timelines and overlapping source IDs, exact explicitly chosen movie, active switch, cold playback with source offline and unchanged originals.',
  );
}
