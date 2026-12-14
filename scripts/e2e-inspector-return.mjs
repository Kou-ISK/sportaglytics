import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { expect } from 'playwright/test';
import { fixtureH264Encoder, primaryModifier } from './e2e-platform.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';

import os from 'node:os';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inspector-'));
const app = await electron.launch(
  getElectronLaunchOptions(path.join(dir, 'profile')),
);
try {
  const main = await app.firstWindow();
  const folder = path.join(dir, 'sorter.stpl');
  await fs.mkdir(folder);
  const definitions = [
    { id: 'a', color: 'blue', duration: 9, rowId: 'phase', rowOrder: 0 },
    { id: 'b', color: 'red', duration: 3, rowId: 'other', rowOrder: 0 },
    { id: 'c', color: 'green', duration: 6, rowId: 'phase', rowOrder: 1 },
  ];
  for (const clip of definitions) {
    execFileSync(ffmpegPath, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      `color=c=${clip.color}:s=1280x720:r=25:d=10`,
      '-c:v',
      fixtureH264Encoder,
      '-pix_fmt',
      'yuv420p',
      path.join(dir, `${clip.id}.mp4`),
    ]);
  }
  await fs.writeFile(
    path.join(folder, 'playlist.json'),
    JSON.stringify({
      schemaVersion: 2,
      id: 'sorter',
      name: 'Sorter review',
      type: 'reference',
      createdAt: 1,
      updatedAt: 1,
      rows: [
        { id: 'phase', name: 'Phase', order: 0, enabled: true },
        { id: 'other', name: 'Other', order: 1, enabled: true },
      ],
      items: definitions.map((clip) => ({
        id: clip.id,
        timelineItemId: clip.id,
        actionName: clip.color,
        ...(clip.id === 'b'
          ? { memo: 'Source note', note: 'Existing note' }
          : {}),
        startTime: 0,
        endTime: clip.duration,
        addedAt: 1,
        rowId: clip.rowId,
        rowOrder: clip.rowOrder,
        videoSource: path.join(dir, `${clip.id}.mp4`),
      })),
    }),
  );
  const other = path.join(dir, 'other.stpl');
  await fs.mkdir(other);
  const read = async (folder) =>
    JSON.parse(await fs.readFile(path.join(folder, 'playlist.json'), 'utf8'));
  const original = await read(folder);
  const control = {
    ...original,
    id: 'other-match',
    items: [original.items[0]],
  };
  await fs.writeFile(
    path.join(other, 'playlist.json'),
    JSON.stringify(control),
  );
  const open = async (folder) => {
    const pending = app.waitForEvent('window');
    await main.evaluate(
      (file) => window.electronAPI.playlist.loadPlaylistFile(file),
      folder,
    );
    const page = await pending;
    return page;
  };
  const idle = await open(other);
  await idle.getByTestId('organizer-clip-a').click();
  const watch = (view) =>
    view.evaluate(() => {
      window.starts = [];
      document.addEventListener(
        'play',
        (event) => {
          if (event.target instanceof HTMLVideoElement)
            window.starts.push(event.target.currentSrc.split('/').pop());
        },
        true,
      );
    });
  await watch(idle);
  const page = await open(folder);
  await page.getByTestId('organizer-clip-c').click();
  const input = page.getByRole('textbox', { name: 'クリップのノート' });
  await watch(page);
  await input.fill('Step');
  await input.press('Space');
  await input.press('a');
  const paused = async (view) =>
    view.evaluate(() =>
      Array.from(document.querySelectorAll('video')).every((v) => v.paused),
    );
  assert.equal(await input.inputValue(), 'Step a');
  assert.ok(await paused(page));
  assert.deepEqual(await page.evaluate(() => window.starts), []);
  await input.press('Shift+Enter');
  await input.press('b');
  await input.press('Enter');
  // No click, focus call or wait for a re-render before Space.
  await page.keyboard.press('Space');
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('video')).some(
      (v) =>
        v.currentSrc.endsWith('/c.mp4') && !v.paused && v.currentTime > 0.15,
    ),
  );
  await page.keyboard.press('Space');
  await expect.poll(() => paused(page)).toBe(true);
  assert.ok(await paused(idle));
  assert.deepEqual(await idle.evaluate(() => window.starts), []);
  assert.deepEqual(await page.evaluate(() => window.starts), ['c.mp4']);
  await page.keyboard.press(primaryModifier + '+s');
  await expect
    .poll(
      async () => (await read(folder)).items.find((x) => x.id === 'c')?.note,
    )
    .toBe('Step a\nb');
  const saved = await read(folder);
  assert.equal(saved.items.length, 3);
  assert.equal(
    saved.items.find((x) => x.id === 'b').note,
    'Existing note\n\nSource note',
  );
  assert.deepEqual(await read(other), control);
  console.log(
    'Inspector Return: exact multiline note, selected C played and stopped, other playlist unchanged',
  );
} finally {
  await app.close();
  await fs.rm(dir, { recursive: true, force: true });
}
