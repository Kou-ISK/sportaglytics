import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { writeSync } from 'node:fs';
import { promisify } from 'node:util';
import { expect } from 'playwright/test';
import { fixtureH264Encoder, primaryModifier } from './e2e-platform.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';

import os from 'node:os';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
const encode = promisify(execFile);
let app;
let dir;
let phase;
let timer;
let started;
const log = result => writeSync(1,
  'INSPECTOR ' + phase + ' ' + result + ' elapsed_ms=' +
  Math.min(999999, Math.round(performance.now() - started)) + '\n');

// Page evaluation, Electron IPC and app.close do not all have Playwright
// deadlines. Bound even a lost IPC response or an unexpected modal on quit.
function stage(name, timeout = 20000) {
  clearTimeout(timer);
  phase = name;
  started = performance.now();
  log('START');
  timer = setTimeout(() => {
    log('TIMEOUT');
    const child = app?.process();
    if (child && child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
    process.exit(1);
  }, timeout);
}

function fail(error) {
  process.exitCode = 1;
  log(error?.name === 'TimeoutError' ? 'TIMEOUT' :
    error?.code === 'ERR_ASSERTION' ? 'ASSERT' :
    error?.killed ? 'CHILD_TIMEOUT' : 'FAIL');
}

try {
  stage('profile');
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inspector-'));
  stage('launch', 35000);
  app = await electron.launch({
    ...getElectronLaunchOptions(path.join(dir, 'profile')),
    timeout: 30000,
  });
  app.context().setDefaultTimeout(15000);
  stage('first-window');
  const main = await app.firstWindow();
  const folder = path.join(dir, 'sorter.stpl');
  await fs.mkdir(folder);
  const definitions = [
    { id: 'a', color: 'blue', duration: 9, rowId: 'phase', rowOrder: 0 },
    { id: 'b', color: 'red', duration: 3, rowId: 'other', rowOrder: 0 },
    { id: 'c', color: 'green', duration: 6, rowId: 'phase', rowOrder: 1 },
  ];
  for (const clip of definitions) {
    stage('encode-' + clip.id, 65000);
    await encode(ffmpegPath, [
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
    ], { timeout: 60000, killSignal: 'SIGKILL' });
  }
  stage('write-playlists');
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
    const [page] = await Promise.all([
      app.waitForEvent('window', { timeout: 15000 }),
      main.evaluate(file => window.electronAPI.playlist.loadPlaylistFile(file), folder),
    ]);
    return page;
  };
  stage('open-control');
  const idle = await open(other);
  stage('select-control');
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
  stage('open-target');
  const page = await open(folder);
  stage('select-target');
  await page.getByTestId('organizer-clip-c').click();
  const input = page.getByRole('textbox', { name: 'クリップのノート' });
  await watch(page);
  // Use Chromium's real composition path. A raw Space key avoids inserting
  // a second text character while the IME owns the uncommitted text.
  stage('compose-start');
  await input.focus();
  const ime = await page.context().newCDPSession(page);
  await input.evaluate(node => {
    window.inspectorIme = { input: false, space: false };
    node.addEventListener('input', event => {
      window.inspectorIme.input = event.isTrusted && event.isComposing;
    }, { once: true });
    node.addEventListener('keydown', event => {
      window.inspectorIme.space = event.isTrusted && event.isComposing && event.code === 'Space';
    }, { once: true });
  });
  await ime.send('Input.imeSetComposition', { text: 'あ', selectionStart: 1, selectionEnd: 1 });
  assert.equal(await input.inputValue(), 'あ');
  stage('compose-space');
  const space = { key: ' ', code: 'Space', windowsVirtualKeyCode: 32 };
  await ime.send('Input.dispatchKeyEvent', { ...space, type: 'rawKeyDown' });
  await ime.send('Input.dispatchKeyEvent', { ...space, type: 'keyUp' });
  assert.deepEqual(await page.evaluate(() => window.inspectorIme), { input: true, space: true });
  assert.ok(await input.evaluate(node => document.activeElement === node));
  assert.deepEqual(await page.evaluate(() => window.starts), []);
  await ime.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 });
  await ime.detach();
  assert.equal(await input.inputValue(), '');
  stage('input-space');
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
  stage('multiline');
  await input.press('Shift+Enter');
  await input.press('b');
  stage('return-space');
  await input.press('Enter');
  // No click, focus call or wait for a re-render before Space.
  await page.keyboard.press('Space');
  stage('selected-play');
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('video')).some(
      (v) =>
        v.currentSrc.endsWith('/c.mp4') && !v.paused && v.currentTime > 0.15,
    ),
  );
  stage('selected-stop');
  await page.keyboard.press('Space');
  await expect.poll(() => paused(page)).toBe(true);
  assert.ok(await paused(idle));
  assert.deepEqual(await idle.evaluate(() => window.starts), []);
  assert.deepEqual(await page.evaluate(() => window.starts), ['c.mp4']);
  stage('save');
  await page.keyboard.press(primaryModifier + '+s');
  await expect
    .poll(
      async () => (await read(folder)).items.find((x) => x.id === 'c')?.note,
    )
    .toBe('Step a\nb');
  stage('saved-data');
  const saved = await read(folder);
  assert.equal(saved.items.length, 3);
  assert.equal(
    saved.items.find((x) => x.id === 'b').note,
    'Existing note\n\nSource note',
  );
  assert.deepEqual(await read(other), control);
  log('PASS');

  // The file can be visible before Main receives the saved renderer state.
  // Bind both paths to their actual windows, not just any clean playlist.
  stage('save-ack');
  const targetWindow = await app.browserWindow(page);
  const controlWindow = await app.browserWindow(idle);
  const expected = [
    { id: await targetWindow.evaluate(win => win.id), file: folder },
    { id: await controlWindow.evaluate(win => win.id), file: other },
  ];
  assert.notEqual(expected[0].id, expected[1].id);
  await expect.poll(() => app.evaluate(({ app: application }, documents) => {
    const require = process.getBuiltinModule('module').createRequire(
      application.getAppPath() + '/package.json',
    );
    const { getPlaylistWindows } = require('./build/electron/src/playlistWindow/state.js');
    const windows = [...getPlaylistWindows().values()];
    return documents.map(({ id, file }) => windows.some(entry =>
      !entry.window.isDestroyed() && entry.window.id === id &&
      entry.filePath === file && entry.isDirty === false));
  }, expected), { timeout: 10000 }).toEqual([true, true]);
  log('PASS');

  const closePlaylist = async (view, nativeWindow) => {
    await Promise.all([
      view.waitForEvent('close', { timeout: 15000 }),
      nativeWindow.evaluate(win => win.close()),
    ]);
    await nativeWindow.dispose();
    log('PASS');
  };
  stage('close-target');
  await closePlaylist(page, targetWindow);
  stage('close-control');
  await closePlaylist(idle, controlWindow);
} catch (error) {
  fail(error);
} finally {
  if (app) {
    stage('close');
    try {
      await app.close();
      log('PASS');
    } catch (error) {
      fail(error);
    }
  }
  if (dir) {
    stage('cleanup');
    try {
      await fs.rm(dir, { recursive: true, force: true });
      log('PASS');
    } catch (error) {
      fail(error);
    }
  }
  clearTimeout(timer);
  if (process.exitCode) process.exit(1);
  // Also diagnose a live child or transport preventing natural Node exit.
  stage('drain');
  timer.unref();
  process.once('beforeExit', () => log('PASS'));
}
