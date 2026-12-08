import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { fixtureH264Encoder } from './e2e-platform.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'native-scvideo-e2e-'));
const profile = path.join(root, 'profile');
const source = path.join(root, 'Original.SCVideo');
const destination = path.join(root, 'copies');
const expected = path.join(destination, 'Imported native.stpkg');
const primary = path.join(source, 'Video', 'Stream0000');
const movie = path.join(primary, 'original.mp4');
const manifest = path.join(primary, 'stream.json');
const timeline = path.join(source, 'Original.SCTimeline');
let app;
const quit = async () => {
  const current = app;
  app = undefined;
  if (!current) return;
  let timer;
  try {
    await Promise.race([
      current.close(),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Native import fixture did not quit')),
          20000,
        );
      }),
    ]);
  } catch (error) {
    const child = current.process();
    if (child?.exitCode === null && child.signalCode === null)
      child.kill('SIGKILL');
    throw error;
  } finally {
    clearTimeout(timer);
  }
};
const launch = (args = []) =>
  electron.launch({
    ...getElectronLaunchOptions(profile, args),
    timeout: 30000,
  });
const videoSelector = '#video_0 video';
const waitForVideo = (page) =>
  page.waitForFunction(
    (selector) => {
      const video = document.querySelector(selector);
      return video && video.readyState >= 2 && video.paused && !video.seeking;
    },
    videoSelector,
    { timeout: 20000 },
  );
const readPlayback = (page) =>
  page.locator(videoSelector).evaluate((video) => ({
    paused: video.paused,
    time: video.currentTime,
    duration: video.duration,
    ready: video.readyState,
    seeking: video.seeking,
    ended: video.ended,
    failure: video.error?.code ?? null,
  }));
const assertPlaybackAdvances = async (page, stage) => {
  await page.bringToFront();
  await waitForVideo(page);
  const before = await readPlayback(page);
  try {
    await page
      .getByRole('button', { name: '再生', exact: true })
      .click({ timeout: 10000 });
    await page.waitForFunction(
      ({ selector, startTime }) => {
        const video = document.querySelector(selector);
        return video && !video.paused && video.currentTime > startTime + 0.3;
      },
      { selector: videoSelector, startTime: before.time },
      { timeout: 10000 },
    );
  } catch (cause) {
    const after = await readPlayback(page).catch(() => null);
    throw new Error(
      `Playback did not advance after ${stage}: ${JSON.stringify({ before, after })}`,
      { cause },
    );
  }
};
try {
  await fs.mkdir(primary, { recursive: true });
  await fs.mkdir(destination);
  await fs.writeFile(
    path.join(source, 'Video', 'video.json'),
    '{"id":"native-video"}',
  );
  await fs.writeFile(
    manifest,
    JSON.stringify({
      id: 'primary',
      name: '試合映像',
      segments: [{ fileName: 'original.mp4', offset: 0 }],
    }),
  );
  await fs.writeFile(
    timeline,
    JSON.stringify({
      timeline: {
        uniqueId: 'native-timeline',
        rows: [
          {
            rowNum: 0,
            name: '空の行',
            color: '#ABCDEF',
            uniqueId: 'empty',
            instances: [],
          },
          {
            rowNum: 1,
            name: 'ラインアウト',
            color: '#123456',
            uniqueId: 'lineout',
            instances: [
              {
                uniqueId: 'instance',
                startTime: 1.125,
                endTime: 3.625,
                notes: '架空メモ',
                labels: [{ name: '中央', group: '位置' }],
              },
              {
                uniqueId: 'overlap',
                startTime: 2.25,
                endTime: 4.875,
                notes: '重なる場面',
                labels: [{ name: '左', group: '位置' }],
              },
            ],
          },
        ],
      },
    }),
  );
  execFileSync(ffmpegPath, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=320x180:r=24:d=6',
    '-threads',
    '2',
    '-c:v',
    fixtureH264Encoder,
    '-pix_fmt',
    'yuv420p',
    '-y',
    movie,
  ]);
  const checkedFiles = [
    movie,
    manifest,
    timeline,
    path.join(source, 'Video', 'video.json'),
  ];
  const originalBytes = await Promise.all(
    checkedFiles.map((file) => fs.readFile(file)),
  );
  app = await launch();
  const main = await app.firstWindow();
  await main.evaluate(() =>
    localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
  );
  await main.reload();
  await app.evaluate(
    ({ dialog, app: nativeApp }, { source, destination }) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [destination],
      });
      if (process.platform === 'darwin') {
        nativeApp.emit('open-file', { preventDefault() {} }, source);
      } else {
        nativeApp.emit('second-instance', {}, [process.execPath, source]);
      }
    },
    { source, destination },
  );
  const dialog = main.getByRole('dialog', {
    name: 'Sportscodeパッケージから新しいプロジェクト',
  });
  await dialog
    .getByText('2行 / 2場面', { exact: false })
    .waitFor({ timeout: 15000 });
  assert.equal(
    await dialog.getByRole('button', { name: 'XMLを選択' }).count(),
    0,
  );
  await dialog
    .getByRole('textbox', { name: '新しいプロジェクト名' })
    .fill('Imported native');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: '保存先を選んで作成' }).click();
  await dialog.waitFor({ state: 'hidden', timeout: 30000 });
  await assertPlaybackAdvances(main, 'confirming import');
  const copiedTimeline = path.join(expected, 'timeline.json');
  const document = JSON.parse(await fs.readFile(copiedTimeline, 'utf8'));
  assert.deepEqual(document.rows, [
    { id: 'empty', name: '空の行', color: '#ABCDEF' },
    { id: 'lineout', name: 'ラインアウト', color: '#123456' },
  ]);
  assert.deepEqual(document.instances, [
    {
      id: 'instance',
      actionName: 'ラインアウト',
      startTime: 1.125,
      endTime: 3.625,
      memo: '架空メモ',
      labels: [{ name: '中央', group: '位置' }],
    },
    {
      id: 'overlap',
      actionName: 'ラインアウト',
      startTime: 2.25,
      endTime: 4.875,
      memo: '重なる場面',
      labels: [{ name: '左', group: '位置' }],
    },
  ]);
  console.log(
    'Native Sportscode import: exact rows and tags, before cold reopen',
  );
  await quit();
  app = await launch([expected]);
  const reopened = await app.firstWindow();
  await assertPlaybackAdvances(reopened, 'cold reopen');
  const page =
    app.windows().find((window) => window.url().endsWith('#/timeline')) ??
    (await app.waitForEvent('window', {
      predicate: (window) => window.url().endsWith('#/timeline'),
      timeout: 20000,
    }));
  await page
    .getByRole('button', { name: '空の行 行', exact: true })
    .waitFor({ timeout: 20000 });
  assert.deepEqual(
    JSON.parse(await fs.readFile(copiedTimeline, 'utf8')),
    document,
  );
  assert.deepEqual(
    await Promise.all(checkedFiles.map((file) => fs.readFile(file))),
    originalBytes,
  );
  console.log(
    'Native Sportscode import: plays after cold reopen, original bytes unchanged',
  );
} finally {
  try {
    await quit();
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}
