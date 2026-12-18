import assert from 'node:assert/strict';
import { verifyDisconnectedTimelineSet } from './e2e-disconnected-timeline-set.mjs';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { fixtureH264Encoder } from './e2e-platform.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';

const root = await fs.mkdtemp(
  path.join(os.tmpdir(), 'sportaglytics-sportscode-'),
);
const sources = path.join(root, 'Synthetic #%.scpkg');
const destination = path.join(root, 'new-projects');
await fs.mkdir(sources);
await fs.mkdir(destination);
const xmlPath = path.join(sources, 'Synthetic #%.xml');
const videoPath = path.join(sources, 'Near', 'Synthetic #%.mp4');
const otherVideoPath = path.join(sources, 'Wide', 'Synthetic #%.mp4');
await fs.mkdir(path.dirname(videoPath));
await fs.mkdir(path.dirname(otherVideoPath));
const baseXml = await fs.readFile(
  'src/features/videoPlayer/components/Setup/SportscodeImport/fixtures/synthetic-edit-list.xml',
  'utf8',
);
const preservedLabels = [
  { group: 'actionType', name: 'same' },
  { group: 'Type', name: 'same' },
  { group: '__proto__', name: 'one' },
  { group: '__proto__', name: 'two' },
  { group: 'constructor', name: 'value' },
  { group: 'toString', name: 'value' },
];
const extraLabels = preservedLabels
  .map(
    ({ group, name }) =>
      `<label><group>${group}</group><text>${name}</text></label>`,
  )
  .join('');
const xml = baseXml.replace('</instance>', `${extraLabels}</instance>`);
await fs.writeFile(xmlPath, xml);
execFileSync(ffmpegPath, [
  '-v',
  'error',
  '-f',
  'lavfi',
  '-i',
  'color=c=blue:s=320x180:r=24:d=20',
  '-threads',
  '2',
  '-c:v',
  fixtureH264Encoder,
  '-pix_fmt',
  'yuv420p',
  '-y',
  videoPath,
]);
execFileSync(ffmpegPath, [
  '-v',
  'error',
  '-f',
  'lavfi',
  '-i',
  'color=c=red:s=320x180:r=24:d=20',
  '-threads',
  '2',
  '-c:v',
  fixtureH264Encoder,
  '-pix_fmt',
  'yuv420p',
  otherVideoPath,
]);
const originalVideo = await fs.readFile(videoPath);
const otherVideo = await fs.readFile(otherVideoPath);
assert.notDeepEqual(originalVideo, otherVideo);
await fs.chmod(xmlPath, 0o444);
await fs.chmod(videoPath, 0o444);
const artifacts =
  process.env.E2E_SCREENSHOT_DIR &&
  path.join(process.env.E2E_SCREENSHOT_DIR, 'sportscode-import');
const screenshot = async (page, name) => {
  if (!artifacts) return;
  await fs.mkdir(artifacts, { recursive: true });
  await page.screenshot({
    path: path.join(artifacts, `${name}.png`),
    animations: 'disabled',
  });
};
const waitForTimeline = async () => {
  for (let attempt = 0; attempt < 400; attempt++) {
    const page = app
      .windows()
      .find((page) => new URL(page.url()).hash === '#/timeline');
    if (page) return page;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('The native Timeline window did not open');
};
let app;
const quitFixture = async () => {
  const current = app;
  app = undefined;
  if (!current) return;
  const child = current.process();
  let timer;
  try {
    const exited = child.exitCode === null && child.signalCode === null
      ? once(child, 'exit')
      : Promise.resolve();
    await Promise.race([
      Promise.all([exited, current.close()]),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('Sportscode fixture did not quit normally')), 20000);
      }),
    ]);
    assert.equal(child.signalCode, null, 'Sportscode fixture must not crash on quit');
    assert.equal(child.exitCode, 0, 'Sportscode fixture must exit successfully');
  } catch (error) {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    throw error;
  } finally {
    clearTimeout(timer);
  }
};
try {
  // Both ordinary installed runs and the Mac --direct-xml invocation exercise
  // this path once, before the separate explicit conversion workflow.
  {
    const { verifyNativeWorkingPackage } = await import('./e2e-native-working-package.mjs');
    const directXml = path.join(root, 'no-session.xml');
    await fs.writeFile(directXml, baseXml.replace(/<SESSION_INFO>.*?<\/SESSION_INFO>/, ''));
    await verifyNativeWorkingPackage({ root, movie: videoPath, xml: directXml });
    const rowXml = path.join(root, 'rows-only.xml');
    await fs.writeFile(rowXml, (await fs.readFile(directXml, 'utf8')).replace(
      /<ALL_INSTANCES>[\s\S]*?<\/ALL_INSTANCES>/, '<ALL_INSTANCES/>',
    ));
    await verifyNativeWorkingPackage({ root, movie: videoPath, xml: rowXml, rowsOnly: true });
  }
  app = await electron.launch({
    ...getElectronLaunchOptions(path.join(root, 'profile')),
    timeout: 60000,
  });
  const main = await app.firstWindow();
  await main.evaluate(() =>
    localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
  );
  await main.reload();
  await app.evaluate(
    ({ dialog }, { sources, xmlPath, videoPath, destination }) => {
      globalThis.importDialogCalls = [];
      globalThis.importDialogResponses = [
        xmlPath,
        videoPath,
        null,
        destination,
        videoPath,
        sources,
        videoPath,
        destination,
      ];
      dialog.showOpenDialog = async (...args) => {
        globalThis.importDialogCalls.push(args.at(-1));
        const chosen = globalThis.importDialogResponses.shift();
        return { canceled: !chosen, filePaths: chosen ? [chosen] : [] };
      };
    },
    { sources, xmlPath, videoPath, destination },
  );
  await main
    .getByRole('button', { name: 'Sportscodeデータから作成', exact: true })
    .click();
  const dialog = main.getByRole('dialog');
  await dialog
    .getByRole('button', { name: 'タイムラインファイルを選択', exact: true })
    .click();
  await dialog.getByText('3行 / 2場面', { exact: false }).waitFor();
  await dialog
    .getByRole('button', { name: '対応する映像を選択', exact: true })
    .click();
  const confirm = dialog.getByRole('checkbox');
  await confirm.check();
  const create = dialog.getByRole('button', {
    name: '保存先を選んで作成',
    exact: true,
  });
  await create.click();
  await create.waitFor();
  assert.deepEqual(
    await fs.readdir(destination),
    [],
    'Cancelling the native destination picker must create nothing',
  );
  await dialog
    .getByRole('spinbutton', { name: 'XML時刻に加える秒数', exact: true })
    .fill('15');
  await confirm.check();
  await create.click();
  const rangeError = dialog
    .getByRole('alert')
    .filter({ hasText: '映像の長さを超えています' });
  await rangeError.waitFor();
  assert.doesNotMatch(
    await rangeError.innerText(),
    /Error invoking remote method|sportscode:import-package/,
    'The visible failure must explain the input problem without an internal IPC channel',
  );
  const errorBounds = await rangeError.boundingBox();
  const dialogBounds = await dialog.boundingBox();
  assert.ok(errorBounds && dialogBounds);
  assert.ok(
    errorBounds.y >= dialogBounds.y &&
      errorBounds.y + errorBounds.height <=
        dialogBounds.y + dialogBounds.height,
    'Import failure must remain visible inside the dialog without extra scrolling',
  );
  assert.deepEqual(
    await fs.readdir(destination),
    [],
    'Out-of-range XML must leave no partial project',
  );
  await screenshot(main, 'time-mismatch');
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await app.evaluate(({ app: nativeApp }, source) => {
    nativeApp.emit('open-file', { preventDefault() {} }, source);
  }, sources);
  // Wait for the actual picker result, not the previous closing dialog.
  await dialog.getByText(
    'Near/Synthetic #%.mp4（候補2本のうち、この1本のみ取り込みます）',
    { exact: true },
  ).waitFor();
  await dialog.getByText('3行 / 2場面', { exact: false }).waitFor();
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await fs.readdir(destination), []);
  await main
    .getByRole('button', { name: 'パッケージを開く', exact: true })
    .click();
  await dialog.getByText('3行 / 2場面', { exact: false }).waitFor();
  await dialog
    .getByText(
      'Near/Synthetic #%.mp4（候補2本のうち、この1本のみ取り込みます）',
      { exact: true },
    )
    .waitFor({ timeout: 5000 });
  assert.equal(await dialog.getByRole('spinbutton').inputValue(), '0');
  await confirm.check();
  await screenshot(main, 'preview');
  await create.click();
  await dialog.waitFor({ state: 'hidden', timeout: 30000 });
  const packages = await fs.readdir(destination);
  assert.deepEqual(packages, ['Synthetic #%.stpkg']);
  const project = path.join(destination, packages[0]);
  const timeline = JSON.parse(
    await fs.readFile(path.join(project, 'timeline.json'), 'utf8'),
  );
  const config = JSON.parse(
    await fs.readFile(path.join(project, '.metadata/config.json'), 'utf8'),
  );
  assert.equal(config.angles.length, 1);
  assert.equal(config.angles[0].clips.length, 1);
  const clip = config.angles[0].clips[0];
  assert.ok(!path.isAbsolute(clip.relativePath));
  assert.deepEqual(
    await fs.readFile(path.join(project, clip.relativePath)),
    originalVideo,
  );
  assert.equal(clip.gapBeforeSeconds, 0);
  assert.equal(timeline.version, 2);
  assert.equal(timeline.instances.length, 2);
  assert.equal(timeline.rows.length, 3);
  assert.equal(timeline.instances[0].startTime, 4.25);
  assert.equal(timeline.instances[0].endTime, 8.75);
  assert.deepEqual(timeline.instances[0].labels.slice(0, 2), [
    { group: '位置', name: '中央' },
    { group: '方向', name: '中央' },
  ]);
  assert.equal(
    timeline.instances[0].memo,
    '架空の場面。#50% & 長いノート。\n2行目。',
  );
  assert.equal(timeline.rows[0].name, 'Falcon 守備');
  assert.equal(timeline.rows[1].color, '#ff8000');
  await main.waitForFunction(
    () => document.querySelector('video')?.readyState >= 2,
  );
  const calls = await app.evaluate(() => globalThis.importDialogCalls);
  assert.deepEqual(calls[0].properties, ['openFile']);
  assert.deepEqual(calls[0].filters[0].extensions, [
    'xml',
    'tlcodes',
    'sctimeline',
  ]);
  assert.deepEqual(calls[1].filters[0].extensions, [
    'mov',
    'mp4',
    'm4v',
    'webm',
  ]);
  assert.deepEqual(calls[2].properties, [
    'openDirectory',
    'treatPackageAsDirectory',
  ]);
  assert.equal(calls[2].filters, undefined);
  assert.equal(await fs.readFile(xmlPath, 'utf8'), xml);
  assert.deepEqual(await fs.readFile(videoPath), originalVideo);
  assert.deepEqual(await fs.readFile(otherVideoPath), otherVideo);
  assert.deepEqual(
    timeline.instances[0].labels.slice(-preservedLabels.length),
    preservedLabels,
  );
  const timelineWindow = await waitForTimeline();
  assert.ok(timelineWindow);
  await timelineWindow
    .getByRole('button', { name: 'Coral 攻撃 行', exact: true })
    .waitFor();
  await timelineWindow.evaluate(
    (id) =>
      window.electronAPI.timelineWindow.sendCommand({
        type: 'update-memo',
        id,
        memo: '再保存した合成ノート 🙂',
      }),
    timeline.instances[0].id,
  );
  for (let attempt = 0; attempt < 100; attempt++) {
    const saved = JSON.parse(
      await fs.readFile(path.join(project, 'timeline.json'), 'utf8'),
    );
    if (saved.instances[0].memo === '再保存した合成ノート 🙂') {
      assert.deepEqual(saved.instances[0].labels, timeline.instances[0].labels);
      break;
    }
    if (attempt === 99) assert.fail('Actual renderer memo edit was not saved');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await screenshot(main, 'created');
  await quitFixture();
  // Simulate the original drive going offline, using only this synthetic fixture.
  const offline = path.join(root, 'Disconnected source');
  await fs.rename(sources, offline);
  app = await electron.launch({
    ...getElectronLaunchOptions(path.join(root, 'profile'), [project]),
    timeout: 60000,
  });
  const reopened = await app.firstWindow();
  await reopened.waitForFunction(
    () => document.querySelector('video')?.readyState >= 2,
  );
  const reopenedTimeline = await waitForTimeline();
  assert.ok(reopenedTimeline);
  await reopenedTimeline
    .getByRole('button', { name: 'Coral 攻撃 行', exact: true })
    .waitFor();
  const loadedInstances = await reopenedTimeline.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const api = window.electronAPI.timelineWindow;
        let unsubscribe = () => {};
        const callback = (payload) => {
          clearTimeout(timeout);
          unsubscribe();
          resolve(payload.timeline);
        };
        const timeout = setTimeout(() => {
          unsubscribe();
          reject(new Error('Cold Timeline sync did not arrive'));
        }, 10000);
        unsubscribe = api.onSync(callback);
        api.sendCommand({ type: 'request-sync' });
      }),
  );
  assert.deepEqual(
    loadedInstances.map(({ startTime, endTime }) => [startTime, endTime]),
    timeline.instances.map(({ startTime, endTime }) => [startTime, endTime]),
  );
  assert.deepEqual(loadedInstances[0].labels, timeline.instances[0].labels);
  assert.equal(loadedInstances[0].memo, '再保存した合成ノート 🙂');
  const reopenedDocument = JSON.parse(
    await fs.readFile(path.join(project, 'timeline.json'), 'utf8'),
  );
  assert.deepEqual(
    reopenedDocument.instances[0].labels,
    timeline.instances[0].labels,
  );
  assert.equal(reopenedDocument.instances[0].memo, '再保存した合成ノート 🙂');
  assert.equal(
    await fs.readFile(path.join(offline, path.basename(xmlPath)), 'utf8'),
    xml,
  );
  assert.deepEqual(
    await fs.readFile(path.join(offline, path.relative(sources, videoPath))),
    originalVideo,
  );
  await screenshot(reopenedTimeline, 'reopened-label-groups');
  console.log(
    'Sportscode XML: explicit video, preserved groups/notes/colors/decimal times, cancelled picker, rejected out-of-range times, separate validated project; native picker options verified through adapter',
  );
  const legacyFile = path.join(root, 'Legacy.TLCodes');
  const legacyText = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>application version</key><integer>11002034</integer>
<key>unique_ID_timeline</key><string>vision-timeline</string>
<key>movie_duration_seconds</key><real>20</real>
<key>controls</key><dict><key>movie_time_seconds_offset</key><real>0</real></dict>
<key>path__linked_movie_path</key><string>/offline/ignored.mp4</string>
<key>drawing</key><data>YWJjZA==</data>
<key>rows</key><array>
  <dict><key>unique_ID</key><string>legacy-row</string><key>row_name</key><string>旧AT</string>
    <key>color</key><dict><key>red</key><integer>65535</integer><key>green</key><integer>32768</integer><key>blue</key><integer>0</integer></dict>
    <key>instances</key><array><dict>
      <key>unique_ID</key><string>legacy-clip</string>
      <key>start_time</key><real>1.25</real><key>end_time</key><real>2.5</real>
      <key>labels</key><array/>
      <key>instance_note</key><string>試合 &amp; メモ&#10;次の局面</string>
    </dict></array>
  </dict>
</array></dict></plist>`;
  const matching = path.join(offline, path.relative(sources, videoPath));
  const wrongLength = path.join(root, 'Wrong length.mp4');
  await fs.writeFile(legacyFile, legacyText);
  execFileSync(ffmpegPath, [
    '-v',
    'error',
    '-i',
    matching,
    '-t',
    '3',
    '-c',
    'copy',
    '-y',
    wrongLength,
  ]);
  const profile = path.join(root, 'legacy-profile');
  const legacyTarget = path.join(destination, 'Legacy.stpkg');
  await quitFixture();
  app = await electron.launch({
    ...getElectronLaunchOptions(profile),
    timeout: 60000,
  });
  const legacyMain = await app.firstWindow();
  await legacyMain.evaluate(() =>
    localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
  );
  await legacyMain.reload();
  await app.evaluate(
    ({ dialog }, options) => {
      const files = [...options];
      dialog.showOpenDialog = async () => {
        const picked = files.shift();
        return { canceled: !picked, filePaths: picked ? [picked] : [] };
      };
    },
    [legacyFile, wrongLength, destination, matching, destination],
  );
  await legacyMain
    .getByRole('button', { name: 'Sportscodeデータから作成', exact: true })
    .click();
  const legacyDialog = legacyMain.getByRole('dialog');
  await legacyDialog
    .getByRole('button', { name: 'タイムラインファイルを選択', exact: true })
    .click();
  await legacyDialog.getByText('1行 / 1場面', { exact: false }).waitFor();
  await legacyDialog.getByText('映像未選択', { exact: true }).waitFor();
  assert.equal(
    await legacyDialog
      .getByRole('spinbutton', { name: 'XML時刻に加える秒数' })
      .count(),
    0,
  );
  await legacyDialog.getByText('元映像の記録尺: 20.00秒').waitFor();
  const chooseMovie = legacyDialog.getByRole('button', {
    name: '対応する映像を選択',
    exact: true,
  });
  const legacyConfirm = legacyDialog.getByRole('checkbox');
  const saveLegacy = legacyDialog.getByRole('button', {
    name: '保存先を選んで作成',
    exact: true,
  });
  await chooseMovie.click();
  await legacyDialog
    .getByText(path.basename(wrongLength), { exact: true })
    .waitFor();
  assert.equal(await legacyConfirm.isChecked(), false);
  await legacyConfirm.check();
  await saveLegacy.click();
  await legacyDialog
    .getByText('旧タイムラインの記録と異なります', { exact: false })
    .waitFor();
  assert.ok(!(await fs.readdir(destination)).includes('Legacy.stpkg'));
  await chooseMovie.click();
  await legacyDialog
    .getByText(path.basename(matching), { exact: true })
    .waitFor();
  assert.equal(await legacyConfirm.isChecked(), false);
  await legacyConfirm.check();
  await saveLegacy.click();
  await legacyDialog.waitFor({ state: 'hidden' });
  await legacyMain.waitForFunction(
    () => document.querySelector('video')?.readyState >= 2,
  );
  const legacyDocument = JSON.parse(
    await fs.readFile(path.join(legacyTarget, 'timeline.json'), 'utf8'),
  );
  assert.deepEqual(legacyDocument, {
    version: 2,
    rows: [{ id: 'legacy-row', name: '旧AT', color: '#ff8000' }],
    instances: [
      {
        id: 'legacy-clip',
        actionName: '旧AT',
        startTime: 1.25,
        endTime: 2.5,
        memo: '試合 & メモ\n次の局面',
        labels: [],
      },
    ],
  });
  await quitFixture();
  app = await electron.launch({
    ...getElectronLaunchOptions(profile, [legacyTarget]),
    timeout: 60000,
  });
  const legacyReopened = await app.firstWindow();
  await legacyReopened.waitForFunction(
    () => document.querySelector('video')?.readyState >= 2,
  );
  const review = await waitForTimeline();
  await review.getByRole('button', { name: '旧AT 行', exact: true }).waitFor();
  const readLegacyMedia = () =>
    legacyReopened.locator('#video_0 video').evaluate((video) => ({
      time: video.currentTime,
      duration: video.duration,
      decoded: video.videoWidth,
      paused: video.paused,
      ready: video.readyState,
      error: video.error?.code ?? null,
      focused: document.hasFocus(),
    }));
  const initialLegacyMedia = await readLegacyMedia();
  assert.ok(initialLegacyMedia.decoded > 0);
  await legacyReopened.bringToFront();
  try {
    if (initialLegacyMedia.paused)
      await legacyReopened
        .getByRole('button', { name: '再生', exact: true })
        .click({ timeout: 10000 });
    await legacyReopened.waitForFunction(
      (start) => {
        const video = document.querySelector('#video_0 video');
        return video && !video.paused && video.currentTime > start + 0.2;
      },
      initialLegacyMedia.time,
      { timeout: 10000 },
    );
  } catch (cause) {
    throw new Error(
      'Reopened TLCodes video did not play: ' +
        JSON.stringify({
          before: initialLegacyMedia,
          after: await readLegacyMedia().catch(() => null),
        }),
      { cause },
    );
  }
  assert.equal(await fs.readFile(legacyFile, 'utf8'), legacyText);
  assert.deepEqual(await fs.readFile(matching), originalVideo);
  assert.deepEqual(
    JSON.parse(
      await fs.readFile(path.join(legacyTarget, 'timeline.json'), 'utf8'),
    ),
    legacyDocument,
  );
  console.log(
    'Sportscode TLCodes: rejected mismatched movie, copied exact rows/notes/times, reopened with decoded playback and unchanged originals',
  );
  await quitFixture();
  for (const missingMedia of [false, true]) {
    const name = missingMedia ? 'Disconnected' : 'Standalone';
    const nativeProfile = path.join(root, name + '-profile');
    const bundle = path.join(root, 'Disconnected.SCVideo');
    if (missingMedia) await fs.mkdir(bundle);
    const sourceFile = path.join(
      missingMedia ? bundle : root,
      'Standalone.SCTimeline',
    );
    const source = JSON.stringify({
      timeline: {
        uniqueId: 'standalone',
        packagePath: 'file:///unavailable.SCVideo',
        rows: [
          {
            rowNum: 1,
            uniqueId: 'row-id',
            name: 'Lineout',
            color: '#225588',
            instances: [
              {
                uniqueId: 'clip-id',
                startTime: 7.5,
                endTime: 9.25,
                notes: 'Synthetic note',
                labels: [{ group: 'Outcome', name: 'Won' }],
              },
            ],
          },
        ],
      },
    });
    await fs.writeFile(sourceFile, source);
    app = await electron.launch(getElectronLaunchOptions(nativeProfile));
    const standaloneMain = await app.firstWindow();
    await standaloneMain.evaluate(() =>
      localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
    );
    await standaloneMain.reload();
    await app.evaluate(
      ({ dialog }, picks) => {
        dialog.showMessageBox = async (...args) => {
          const options = args.at(-1);
          if (options.buttons?.includes('タイムラインと別の映像を使う'))
            return { response: 1 };
          throw Error('Unexpected source dialog');
        };
        dialog.showOpenDialog = async () => {
          const picked = picks.shift();
          return { canceled: !picked, filePaths: picked ? [picked] : [] };
        };
      },
      [missingMedia ? bundle : sourceFile, matching, destination],
    );
    await standaloneMain
      .getByRole('button', { name: 'Sportscodeデータから作成', exact: true })
      .click();
    const standaloneDialog = standaloneMain.getByRole('dialog');
    await standaloneDialog
      .getByRole('button', {
        name: missingMedia
          ? 'Sportscodeパッケージを選択'
          : 'タイムラインファイルを選択',
      })
      .click();
    await standaloneDialog.getByText('1行 / 1場面', { exact: false }).waitFor();
    await standaloneDialog.getByText('映像未選択', { exact: true }).waitFor();
    const createStandalone = standaloneDialog.getByRole('button', {
      name: '保存先を選んで作成',
    });
    assert.ok(await createStandalone.isDisabled());
    await standaloneDialog
      .getByRole('button', { name: '対応する映像を選択' })
      .click();
    await standaloneDialog.getByRole('checkbox').check();
    await createStandalone.click();
    await standaloneDialog.waitFor({ state: 'hidden' });
    const standaloneTarget = path.join(destination, name + '.stpkg');
    const saved = JSON.parse(
      await fs.readFile(path.join(standaloneTarget, 'timeline.json'), 'utf8'),
    );
    assert.deepEqual(saved.rows, [
      { id: 'row-id', name: 'Lineout', color: '#225588' },
    ]);
    assert.deepEqual(saved.instances, [
      {
        id: 'clip-id',
        actionName: 'Lineout',
        startTime: 7.5,
        endTime: 9.25,
        memo: 'Synthetic note',
        labels: [{ group: 'Outcome', name: 'Won' }],
      },
    ]);
    await standaloneMain.waitForFunction(
      () => document.querySelector('#video_0 video')?.videoWidth > 0,
    );
    await (await waitForTimeline()).getByRole('button', {name:'Lineout 行', exact:true}).waitFor();
    await quitFixture();
    app = await electron.launch(
      getElectronLaunchOptions(nativeProfile, [standaloneTarget]),
    );
    const reopenedStandalone = await app.firstWindow();
    await reopenedStandalone.waitForFunction(
      () => document.querySelector('#video_0 video')?.videoWidth > 0,
    );
    await (await waitForTimeline())
      .getByRole('button', { name: 'Lineout 行', exact: true })
      .waitFor();
    assert.equal(await fs.readFile(sourceFile, 'utf8'), source);
    assert.deepEqual(await fs.readFile(matching), originalVideo);
    await quitFixture();
    if (missingMedia) {
      const set = path.join(root, 'Recovered.SCVideo');
      await fs.mkdir(set);
      const alternate = path.join(set, 'Alternate.SCTimeline');
      const active = path.join(set, 'Selected.SCTimeline');
      await fs.writeFile(active, source);
      const second = JSON.parse(source);
      second.timeline.uniqueId = 'alternate';
      second.timeline.rows[0].name = 'Scrum';
      Object.assign(second.timeline.rows[0].instances[0], {
        startTime: 1.25,
        endTime: 2.75,
        notes: 'Other note',
        labels: [{ group: 'Result', name: 'Won' }],
      });
      await fs.writeFile(alternate, JSON.stringify(second));
      const openCopy = async (file) => {
        app = await electron.launch(
          getElectronLaunchOptions(nativeProfile, file ? [file] : []),
        );
        return app.firstWindow();
      };
      const main = await openCopy();
      await verifyDisconnectedTimelineSet({
        app,
        main,
        bundle: set,
        active,
        alternate,
        destination,
        sourceMovie: path.join(offline, path.relative(sources, otherVideoPath)),
        alternateMovie: matching,
        getTimeline: waitForTimeline,
        quit: quitFixture,
        openCopy,
      });
    }
    console.log(
      name +
        ': explicit media selection, exact data, cold reopen and unchanged sources passed.',
    );
  }
} finally {
  try {
    await quitFixture();
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}
