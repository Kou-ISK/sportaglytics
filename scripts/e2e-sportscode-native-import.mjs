import { verifyNativeWorkingPackage } from './e2e-native-working-package.mjs';
import {
  reopenTimelineExport,
  verifyTimelineReplacement,
  verifyRawTimelineReimport,
  verifySelectedTimelineExport,
} from './e2e-export-selected-sctimeline.mjs';
import { openMatrix, useActionAxes } from './e2e-front-timeline-matrix.mjs';
import { openTimelineFind } from './e2e-front-timeline-find.mjs';
import assert from 'node:assert/strict';
import { deliverFixtureToRunningApp } from './e2e-external-open-real.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { fixtureH264Encoder } from './e2e-platform.mjs';
import { ffmpegPath, ffprobePath } from './media-tool-paths.mjs';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'native-scvideo-e2e-'));
const profile = path.join(root, 'profile');
const source = path.join(root, '練習 映像.SCVideo');
const destination = path.join(root, 'copies');
const expected = path.join(destination, 'Imported native.stpkg');
const primary = path.join(source, 'Video', 'Stream0000');
const movie = path.join(primary, 'original.mp4');
const manifest = path.join(primary, 'stream.json');
const secondary = path.join(source, 'Video', 'Stream0001');
const secondMovie = path.join(secondary, 'sideline.mp4');
const secondManifest = path.join(secondary, 'stream.json');
const timeline = path.join(source, 'Original.SCTimeline');
const unselectedTimeline = path.join(source, 'Other.SCTimeline');
const retainAll = process.argv.includes('--retain-timelines');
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
    ...getElectronLaunchOptions(profile, ['--mute-audio', ...args]),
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
  await fs.mkdir(secondary);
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
    secondManifest,
    JSON.stringify({
      id: 'sideline',
      name: 'サイド映像',
      isAudioMuted: true,
      segments: [{ fileName: 'sideline.mp4', offset: 0 }],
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
  await fs.writeFile(
    unselectedTimeline,
    JSON.stringify({
      timeline: {
        uniqueId: 'other-timeline',
        rows: [
          {
            rowNum: 0,
            uniqueId: 'alt',
            name: '別の行',
            color: '#332211',
            instances: [
              {
                uniqueId: 'instance',
                startTime: 0.25,
                endTime: 0.5,
                notes: '別場面',
                labels: [],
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
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:sample_rate=48000:duration=6',
    '-af',
    'volume=0.2',
    '-c:a',
    'aac',
    '-threads',
    '2',
    '-c:v',
    fixtureH264Encoder,
    '-pix_fmt',
    'yuv420p',
    '-y',
    movie,
  ]);
  execFileSync(ffmpegPath, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=blue:s=320x180:r=24:d=6',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=880:sample_rate=48000:duration=6',
    '-c:a',
    'aac',
    '-threads',
    '2',
    '-c:v',
    fixtureH264Encoder,
    '-pix_fmt',
    'yuv420p',
    '-y',
    secondMovie,
  ]);
  const checkedFiles = [
    movie,
    manifest,
    secondMovie,
    secondManifest,
    timeline,
    unselectedTimeline,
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
  const useInstalledWindowsHandoff =
    process.platform === 'win32' &&
    process.env.E2E_WINDOWS_REAL_HANDOFF === '1';
  await app.evaluate(
    (
      { dialog, app: nativeApp },
      { source, destination, timeline, useInstalledWindowsHandoff },
    ) => {
      globalThis.__sctimelineChoice = null;
      const prior = dialog.showMessageBox;
      dialog.showMessageBox = async (...args) => {
        const opts = args.at(-1);
        if (opts.message !== 'ミュート指定のある映像をどう開きますか？') return prior(...args);
        globalThis.__audioChoice = opts.detail;
        return { response: opts.buttons.indexOf('元の音声で取り込む…') };
      };
      dialog.showOpenDialog = async (...args) => {
        const options = args.at(-1);
        const chooseTimeline = options.filters?.some((filter) =>
          filter.extensions?.includes('sctimeline'),
        );
        if (chooseTimeline) {
          globalThis.__sctimelineChoice = {
            title: options.title,
            properties: options.properties,
          };
        }
        return {
          canceled: false,
          filePaths: [chooseTimeline ? timeline : destination],
        };
      };
      if (useInstalledWindowsHandoff) return;
      if (process.platform === 'darwin') {
        nativeApp.emit('open-file', { preventDefault() {} }, source);
      } else {
        nativeApp.emit('second-instance', {}, [process.execPath, source]);
      }
    },
    { source, destination, timeline, useInstalledWindowsHandoff },
  );
  if (useInstalledWindowsHandoff) {
    deliverFixtureToRunningApp(source, profile);
  }
  const dialog = main.getByRole('dialog', {
    name: 'Sportscodeパッケージから新しいプロジェクト',
  });
  await dialog
    .getByText('2行 / 2場面', { exact: false })
    .waitFor({ timeout: 15000 });
  await dialog.getByText('2アングルの映像', { exact: true }).waitFor();
  assert.match(await app.evaluate(() => globalThis.__audioChoice), /Stream0001.*サイド映像/);
  const selectedVia = await app.evaluate(() => globalThis.__sctimelineChoice);
  assert.equal(selectedVia?.title, '読み込むSportscodeタイムラインを選択');
  assert.ok(selectedVia.properties.includes('openFile'));
  assert.equal(
    await dialog
      .getByRole('button', { name: 'タイムラインファイルを選択' })
      .count(),
    0,
  );
  await dialog
    .getByRole('textbox', { name: '新しいプロジェクト名' })
    .fill('Imported native');
  await dialog
    .getByRole('alert')
    .filter({ hasText: /元のミュート設定は引き継げません.*サイド映像/ })
    .waitFor({ timeout: 10000 });
  assert.equal(
    await dialog
      .getByRole('button', { name: '保存先を選んで作成' })
      .isEnabled(),
    false,
  );
  if (retainAll)
    await dialog
      .getByRole('checkbox', { name: /すべてのタイムライン/ })
      .check();
  await dialog
    .getByRole('checkbox', { name: '音声が再生される可能性を確認しました' })
    .check();
  await dialog.getByRole('button', { name: '保存先を選んで作成' }).click();
  await dialog.waitFor({ state: 'hidden', timeout: 30000 });
  await assertPlaybackAdvances(main, 'confirming import');
  const metadata = JSON.parse(
    await fs.readFile(path.join(expected, '.metadata', 'config.json'), 'utf8'),
  );
  assert.equal(metadata.sportscodeImport.sourceAudioMuted, true);
  assert.deepEqual(metadata.sportscodeImport.audioSettings, [
    { angleId: 'sportscode-Stream0000', name: '試合映像' },
    {
      angleId: 'sportscode-Stream0001',
      name: 'サイド映像',
      isAudioMuted: true,
    },
  ]);
  assert.equal(metadata.sportscodeImport.timelineName, 'Original.SCTimeline');
  assert.deepEqual(
    metadata.angles.map((angle) => [
      angle.name,
      angle.role,
      angle.clips[0].timelineStartSeconds,
    ]),
    [
      ['試合映像', 'primary', 0],
      ['サイド映像', 'secondary', 0],
    ],
  );
  const copiedSecond = path.resolve(
    expected,
    metadata.angles[1].clips[0].relativePath,
  );
  assert.equal(
    execFileSync(
      ffprobePath,
      [
        '-v',
        'error',
        '-select_streams',
        'a:0',
        '-show_entries',
        'stream=codec_name',
        '-of',
        'csv=p=0',
        copiedSecond,
      ],
      { encoding: 'utf8' },
    ).trim(),
    'aac',
  );
  assert.ok(copiedSecond.startsWith(path.join(expected, 'videos') + path.sep));
  assert.deepEqual(await fs.readFile(copiedSecond), originalBytes[2]);
  const copiedMedia = path.resolve(
    expected,
    metadata.angles[0].clips[0].relativePath,
  );
  assert.ok(copiedMedia.startsWith(path.join(expected, 'videos') + path.sep));
  assert.deepEqual(await fs.readFile(copiedMedia), originalBytes[0]);
  const audioInfo = JSON.parse(
    execFileSync(
      ffprobePath,
      [
        '-v',
        'error',
        '-select_streams',
        'a',
        '-show_entries',
        'stream=codec_name,sample_rate',
        '-of',
        'json',
        copiedMedia,
      ],
      { encoding: 'utf8' },
    ),
  );
  assert.deepEqual(audioInfo.streams, [
    { codec_name: 'aac', sample_rate: '48000' },
  ]);
  const copiedTimeline = path.join(expected, 'timeline.json');
  const stored = JSON.parse(await fs.readFile(copiedTimeline, 'utf8'));
  const document = retainAll
    ? stored.timelines.find((entry) => entry.name === stored.active).document
    : stored;
  assert.equal(stored.version, retainAll ? 3 : 2);
  assert.deepEqual(document.rows, [
    { id: 'empty', name: '空の行', color: '#ABCDEF' },
    { id: 'lineout', name: 'ラインアウト', color: '#123456' },
  ]);
  assert.deepEqual(document.instances, [
    {
      id: retainAll
        ? 'st-multi:' + JSON.stringify([path.basename(timeline), 'instance'])
        : 'instance',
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
  await reopened.getByRole('button', { name: '一時停止', exact: true }).click();
  await page.getByRole('slider', { name: 'タイムラインの再生位置' }).waitFor();
  await page.evaluate(() =>
    window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time: 2.25 }),
  );
  await reopened.waitForFunction(() => {
    const first = document.querySelector('#video_0 video');
    const second = document.querySelector('#video_1 video');
    return (
      first?.readyState >= 2 &&
      second?.readyState >= 2 &&
      !first.seeking &&
      !second.seeking &&
      Math.abs(first.currentTime - 2.25) < 0.15 &&
      Math.abs(second.currentTime - 2.25) < 0.15 &&
      first.currentSrc !== second.currentSrc
    );
  });
  assert.deepEqual(
    JSON.parse(await fs.readFile(copiedTimeline, 'utf8')),
    stored,
  );
  if (retainAll) {
    await verifySelectedTimelineExport(
      app,
      reopened,
      path.join(root, 'First.SCTimeline'),
      document,
    );
    const matrix = await openMatrix(app, page);
    await useActionAxes(matrix);
    await matrix
      .getByRole('button', { name: /ラインアウト.*行の映像を再生/ })
      .click();
    await matrix.getByRole('button', {name:'場面一覧'}).click();
    await matrix.getByRole('dialog').getByText(/^件数: 2件/).waitFor();
    const find = await openTimelineFind(app, page, true);
    const search = find.getByRole('textbox', {
      name: '行名・ラベル・ノートを検索',
    });
    const results = find.getByRole('list', { name: '場面検索の結果' });
    await search.fill('ラインアウト');
    await results.getByRole('button').first().waitFor();
    const beforeSwitch = JSON.parse(await fs.readFile(copiedTimeline, 'utf8'));
    assert.deepEqual(beforeSwitch, stored);
    await reopened
      .getByRole('combobox', { name: '表示するタイムライン' })
      .click();
    await reopened.getByRole('option', { name: 'Other.SCTimeline' }).click();
    await page
      .getByRole('button', { name: '別の行 行', exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole('button', { name: 'ラインアウト 行', exact: true })
        .count(),
      0,
    );
    await search.fill('ラインアウト');
    await find.getByText('一致する場面がありません', { exact: true }).waitFor();
    await find
      .getByText('Front Timeline · Other.SCTimeline', { exact: true })
      .waitFor();
    await matrix.getByRole('dialog').waitFor({state:'hidden'});
    await openMatrix(app, page, matrix);
    await useActionAxes(matrix);
    await matrix
      .getByRole('button', { name: /別の行.*行の映像を再生/ })
      .waitFor();
    assert.equal(
      await matrix
        .getByRole('button', { name: /ラインアウト.*行の映像を再生/ })
        .count(),
      0,
    );
    await search.fill('別の行');
    await results.getByRole('button').first().waitFor();
    await quit();
    app = await launch([expected]);
    const next = await app.firstWindow();
    await next
      .getByRole('combobox', { name: '表示するタイムライン' })
      .filter({ hasText: 'Other.SCTimeline' })
      .waitFor();
    await assertPlaybackAdvances(next, 'retained timeline after cold reopen');
    const savedSet = JSON.parse(await fs.readFile(copiedTimeline, 'utf8'));
    assert.equal(savedSet.active, 'Other.SCTimeline');
    await verifySelectedTimelineExport(
      app,
      next,
      path.join(root, 'Second.SCTimeline'),
      savedSet.timelines.find((entry) => entry.name === savedSet.active)
        .document,
    );
    console.log(
      'SCTimeline export: File menu preserved both selected timelines independently, row order, empty row, IDs, colors and exact labeled clip intervals.',
    );
    assert.equal(
      savedSet.timelines.find((entry) => entry.name === savedSet.active)
        .document.instances[0].id,
      'st-multi:' + JSON.stringify([savedSet.active, 'instance']),
    );
    assert.deepEqual(
      savedSet.timelines.find((entry) => entry.name === path.basename(timeline))
        .document,
      document,
    );
    const replaced = await verifyTimelineReplacement(app, next, path.join(root, 'Second.SCTimeline'), copiedTimeline, savedSet);
    await quit();
    app = await launch([expected]);
    const afterReplacement = await app.firstWindow();
    await assertPlaybackAdvances(afterReplacement, 'reopen after menu import');
    assert.deepEqual(JSON.parse(await fs.readFile(copiedTimeline, 'utf8')), replaced);
    await verifySelectedTimelineExport(
      app, afterReplacement, path.join(root, 'Edited.SCTimeline'),
      replaced.timelines.find(t => t.name === replaced.active).document,
    );
    await verifyRawTimelineReimport(app, afterReplacement, unselectedTimeline, copiedTimeline, savedSet);
    await quit();
    app = await launch();
    await reopenTimelineExport(
      app,
      path.join(root, 'First.SCTimeline'),
      movie,
      destination,
      document,
    );
  }
  assert.deepEqual(
    await Promise.all(checkedFiles.map((file) => fs.readFile(file))),
    originalBytes,
  );
  if (retainAll) {
    await quit();
    await verifyNativeWorkingPackage({ root, source, timeline, movie, manifest, secondMovie, otherTimeline: unselectedTimeline });
  } else {
    await quit();
    await verifyNativeWorkingPackage({ root, source, timeline, movie, manifest });
    await verifyNativeWorkingPackage({ root, source, timeline, movie, manifest, secondMovie });
  }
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
