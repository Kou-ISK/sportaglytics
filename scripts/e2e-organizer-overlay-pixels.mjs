import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ffmpegPath } from './media-tool-paths.mjs';

function textMask(file) {
  const pixels = execFileSync(ffmpegPath, [
    '-v',
    'error',
    '-ss',
    '0.5',
    '-i',
    file,
    '-frames:v',
    '1',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    'pipe:1',
  ]);
  assert.equal(pixels.length, 320 * 180 * 3);
  const mask = new Uint8Array(320 * 30);
  for (let p = 0; p < mask.length; p++) {
    const i = pixels.length - mask.length * 3 + p * 3;
    mask[p] = Number(
      pixels[i] > 150 && pixels[i + 1] > 150 && pixels[i + 2] > 150,
    );
  }
  assert.ok(mask.includes(1), 'missing text on blue frame');
  return mask;
}

// Each export contains one identical clip. Only one source/display field
// changes at a time, preserving the instance number, encoding and timestamp.
export async function verifyOrganizerOverlayPixels({
  app,
  main,
  dir,
  output,
  original,
  playlistPath,
  progress,
  clickExportMenu,
}) {
  const template = JSON.parse(
    await fs.readFile(path.join(playlistPath, 'playlist.json'), 'utf8'),
  );
  const baseline = textMask(original);
  const closeProgress = async (page) => {
    const closed = page.waitForEvent('close');
    await (await app.browserWindow(page)).evaluate((win) => win.close());
    await closed;
  };
  let previousProgress = progress;
  for (const variant of ['source', 'organizer']) {
    const document = structuredClone(template);
    document.id = 'row-render-' + variant;
    if (variant === 'source') document.items[0].actionName = 'DIFFERENT SOURCE';
    else document.rows[0].name = 'I';
    const folder = path.join(dir, document.id + '.stpl');
    await fs.mkdir(folder);
    await fs.writeFile(
      path.join(folder, 'playlist.json'),
      JSON.stringify(document),
    );
    const opened = app.waitForEvent('window');
    await main.evaluate(
      (file) => window.electronAPI.playlist.loadPlaylistFile(file),
      folder,
    );
    const page = await opened;
    await page.getByTestId('organizer-clip-review-one').waitFor();
    await clickExportMenu(page);
    const dialog = page.getByRole('dialog', {
      name: 'プレイリストのMP4書き出し',
      exact: true,
    });
    await dialog.getByLabel('ファイル名 (拡張子不要)').fill(document.id);
    await dialog.getByRole('radio', { name: '含める', exact: true }).check();
    await closeProgress(previousProgress);
    const openedProgress = app.waitForEvent('window');
    await dialog.getByRole('button', { name: '書き出す', exact: true }).click();
    previousProgress = await openedProgress;
    await previousProgress
      .getByText('書き出し完了', { exact: true })
      .waitFor({ timeout: 60000 });
    const files = (await fs.readdir(output)).filter(
      (file) => file.startsWith(document.id) && file.endsWith('.mp4'),
    );
    assert.equal(files.length, 1);
    const mask = textMask(path.join(output, files[0]));
    const changed = mask.reduce(
      (n, bit, index) => n + Number(bit !== baseline[index]),
      0,
    );
    if (variant === 'source')
      assert.equal(changed, 0, 'source-only rename altered encoded overlay');
    else
      assert.ok(
        changed > 5,
        'Organizer-only rename did not change encoded text',
      );
    console.log(
      'Decoded Organizer overlay pixel changes after ' +
        variant +
        '-only rename:',
      changed,
    );
  }
}
