import { writeSync } from 'node:fs';
import { once } from 'node:events';
import { finishDesktop } from './macos/signed-process-boundary.mjs';
import { generateVideoInput } from './macos/release-video-input.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { _electron as electron } from 'playwright';
import { expect } from 'playwright/test';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { fixtureH264Encoder, primaryModifier } from './e2e-platform.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';
import {
  inspectLoadedYouTubeBootstrap,
  isClassifiedStartupRequest,
} from './e2e-tactical-startup-http.mjs';

const work = await fs.mkdtemp(path.join(os.tmpdir(), 'sportaglytics-board-'));
const bundle = path.join(work, 'tactics.stpl');
await fs.mkdir(bundle);
const source = path.join(work, 'pitch.mp4');
generateVideoInput(ffmpegPath, [
  '-v',
  'error',
  '-f',
  'lavfi',
  '-i',
  'color=c=0x244B3C:s=640x360:r=30:d=5',
  '-c:v',
  fixtureH264Encoder,
  '-pix_fmt',
  'yuv420p',
  '-y',
  source,
]);
const documentPath = path.join(bundle, 'playlist.json');
await fs.writeFile(
  documentPath,
  JSON.stringify({
    id: 'board-e2e',
    name: 'Tactical board',
    type: 'reference',
    createdAt: 1,
    updatedAt: 1,
    items: [
      {
        id: 'clip-one',
        timelineItemId: null,
        actionName: 'Team A',
        startTime: 0,
        endTime: 5,
        addedAt: 1,
        videoSource: source,
      },
    ],
  }),
);
const app = await electron.launch(
  getElectronLaunchOptions(path.join(work, 'profile')),
);
let diagnostics = '';
const remote = [];
const pending = new Set();
let recognitionStarted = false;
app.context().on('request', (request) => {
  pending.add(request);
  if (/^https?:\/\//.test(request.url())) {
    remote.push({
      url: request.url(),
      type: request.resourceType(),
      phase: recognitionStarted ? 'recognition' : 'startup',
    });
  }
});
app.context().on('requestfinished', (request) => pending.delete(request));
app.context().on('requestfailed', (request) => pending.delete(request));
app.process().stderr.on('data', (data) => {
  diagnostics = (diagnostics + data.toString()).slice(-5000);
});
try {
  // Neither recognition code, models nor footage may be fetched from a server.
  await app.context().route(/^https?:\/\//, (route) => route.abort());
  const main = await app.firstWindow();
  console.log('Application ready');
  await main.evaluate(() =>
    localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
  );
  console.log('Opening playlist');
  const [page] = await Promise.all([
    app.waitForEvent('window'),
    main.evaluate(
      (folder) => window.electronAPI.playlist.loadPlaylistFile(folder),
      bundle,
    ),
  ]);
  page.setDefaultTimeout(15000);
  await (
    await app.browserWindow(page)
  ).evaluate((window) => window.setContentSize(1200, 900));
  await page.getByTestId('organizer-clip-clip-one').waitFor();
  await page.getByRole('button', { name: 'Paint', exact: true }).click();
  await page.getByLabel('Paint クリップ').getByRole('button').first().click();
  await page.getByRole('tab', { name: 'ピッチ' }).click();
  await page.getByRole('button', { name: '4点で較正' }).click();
  await page.getByRole('button', { name: '22m〜中央', exact: true }).click();
  await page.getByRole('button', { name: '較正を保存', exact: true }).click();
  // Exercise a real pending seek on the same paused preview when the
  // board opens. The dialog must recover without closing or recalibration.
  const openBoard = page.getByRole('button', { name: '戦術盤を開く' });
  await page.waitForFunction(() =>
    [...document.querySelectorAll('video')].some(
      (v) => v.currentSrc && v.readyState >= 2 && v.paused,
    ),
  );
  await openBoard.evaluate((button) => {
    button.addEventListener(
      'click',
      () => {
        const video = [...document.querySelectorAll('video')].find(
          (v) => v.currentSrc && v.readyState >= 2 && v.paused,
        );
        if (!video) return;
        // Keep the target within the existing calibration tolerance.
        video.currentTime = Math.min(
          video.currentTime + 0.05,
          video.duration - 0.05,
        );
        button.ownerDocument.documentElement.dataset.boardSeekStarted = String(
          video.seeking,
        );
      },
      { once: true, capture: true },
    );
  });
  await openBoard.click();
  const seekStarted = await page
    .locator('html')
    .getAttribute('data-board-seek-started');
  assert.equal(
    seekStarted,
    'true',
    'opening must overlap a real in-flight seek',
  );
  const dialog = page.getByRole('dialog', { name: /戦術盤/ });
  await dialog.waitFor();
  // The enabled action proves the stopped frame and calibration are ready.
  // Streaming/local media need not reach page-wide network idle. The abort route
  // stays installed and every HTTP request after recognition starts still fails.
  const recognize = dialog.getByRole('button', {
    name: '映像から配置候補を認識',
  });
  try {
    await expect(recognize).toBeEnabled({ timeout: 15000 });
  } catch (error) {
    console.error('Tactical board readiness:', await dialog.innerText());
    throw error;
  }
  const evidence = [
    ...(await inspectLoadedYouTubeBootstrap(main)),
    ...(await inspectLoadedYouTubeBootstrap(page)),
  ];
  console.log(
    'Loaded YouTube startup bootstrap evidence:',
    JSON.stringify(evidence),
  );
  const verifiedWidgetUrls = evidence.flatMap(
    (script) => script.declaredWidgetUrls,
  );
  assert.ok(
    remote.every((request) =>
      isClassifiedStartupRequest(request, verifiedWidgetUrls),
    ),
    `Unexpected startup HTTP request: ${JSON.stringify(remote)}`,
  );
  console.log(
    'Board ready; active requests:',
    JSON.stringify(
      [...pending].map((request) => ({
        url: request.url(),
        type: request.resourceType(),
      })),
    ),
  );
  // An isolated local MP4 must not bootstrap the online tech in either window.
  assert.equal(evidence.length, 0, 'unexpected loaded YouTube bootstrap');
  assert.equal(remote.length, 0, 'unexpected network request on local startup');
  const startupRequestCount = remote.length;
  recognitionStarted = true;
  console.log('Board open; running bundled model');
  await recognize.click();
  await dialog
    .getByText(/ピッチ内の候補がありません。|映像の認識に失敗しました。/)
    .waitFor({ timeout: 120000 });
  assert.equal(
    await dialog
      .getByText('映像の認識に失敗しました。', { exact: false })
      .count(),
    0,
    'Bundled recognition must complete successfully',
  );
  assert.equal(
    remote.length - startupRequestCount,
    0,
    `Recognition must work with all HTTP requests blocked: ${JSON.stringify(remote)}`,
  );
  const field = dialog.getByLabel('戦術盤のピッチ');
  const clickPitch = async (x, y) => {
    const screen = await field.evaluate(
      (svg, p) => {
        const result = new DOMPoint(p.x, p.y).matrixTransform(
          svg.getScreenCTM(),
        );
        return { x: result.x, y: result.y };
      },
      { x, y },
    );
    await page.mouse.click(screen.x, screen.y);
  };
  await dialog
    .getByLabel('戦術盤のツール')
    .getByRole('button', { name: 'チームA', exact: true })
    .click();
  await clickPitch(20, 40);
  await clickPitch(40, 45);
  await dialog
    .getByLabel('戦術盤のツール')
    .getByRole('button', { name: 'ボール', exact: true })
    .click();
  await clickPitch(25, 42);
  await dialog.getByRole('button', { name: 'チームA 1', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Backspace');
  assert.equal(
    await dialog
      .getByRole('button', { name: 'チームA 1', exact: true })
      .count(),
    0,
  );
  await dialog.getByRole('button', { name: '戦術盤を元に戻す' }).click();
  await dialog
    .getByRole('button', { name: 'チームA 1', exact: true })
    .waitFor();
  await dialog
    .getByLabel('戦術盤のツール')
    .getByRole('button', { name: '矢印', exact: true })
    .click();
  await clickPitch(25, 42);
  await page.keyboard.press('Escape');
  assert.equal(
    await dialog.isVisible(),
    true,
    'Escape must cancel the unfinished arrow, not the board',
  );
  await clickPitch(25, 42);
  await clickPitch(38, 45);
  const png = path.join(work, 'board.png');
  await app.evaluate(({ dialog }, output) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: output });
  }, png);
  await dialog.getByRole('button', { name: 'PNG画像を書き出す' }).click();
  const deadline = Date.now() + 15000;
  // fs.writeFile creates/truncates the file before writing its data. Existence
  // alone can expose an empty/partial PNG, especially on Windows. IEND is the
  // final complete PNG chunk; the subsequent FFmpeg decode validates the image.
  const pngEnd = Buffer.from('0000000049454e44ae426082', 'hex');
  let pngData = Buffer.alloc(0);
  while (Date.now() < deadline) {
    pngData = await fs.readFile(png).catch(() => Buffer.alloc(0));
    if (pngData.subarray(-12).equals(pngEnd)) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(
    pngData.subarray(-12).equals(pngEnd),
    true,
    'PNG write completed',
  );
  assert.equal(pngData.subarray(1, 4).toString(), 'PNG');
  const pixels = execFileSync(
    ffmpegPath,
    ['-v', 'error', '-i', png, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    { maxBuffer: 8 * 1024 * 1024 },
  );
  const imageWidth = Math.round((1600 * 80) / 110);
  const offset =
    (Math.round((70 / 110) * 1600) * imageWidth +
      Math.round((35 / 80) * imageWidth)) *
    3;
  assert.deepEqual(
    [...pixels.subarray(offset, offset + 3)],
    [36, 75, 60],
    'PNG must contain the actual pitch surface',
  );

  const screenshots = process.env.E2E_SCREENSHOT_DIR;
  if (screenshots) {
    await fs.mkdir(screenshots, { recursive: true });
    await page.screenshot({
      path: path.join(screenshots, 'tactical-board.png'),
      animations: 'disabled',
    });
  }
  await dialog.getByRole('button', { name: '戦術盤を保存' }).click();
  await page.getByLabel('Paint 描画キャンバス').first().focus();
  await page.keyboard.press(`${primaryModifier}+S`);
  let saved;
  for (let i = 0; i < 100; i++) {
    try {
      saved = JSON.parse(await fs.readFile(documentPath, 'utf8'));
    } catch {
      /* Await the asynchronous save. */
    }
    if (saved?.items[0]?.annotation?.tacticalBoard?.primary) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(
    saved.items.length,
    1,
    'Deleting a board marker must not delete the clip',
  );
  assert.equal(
    saved.items[0].annotation.tacticalBoard.primary.markers.length,
    3,
  );
  assert.equal(
    saved.items[0].annotation.tacticalBoard.primary.arrows.length,
    1,
  );
  assert.deepEqual(saved.items[0].annotation.pitchCalibration.primary.region, {
    x: 0,
    y: 22,
    width: 70,
    length: 28,
  });
  await page.reload();
  await page.getByRole('button', { name: 'Paint', exact: true }).click();
  await page.getByLabel('Paint クリップ').getByRole('button').first().click();
  await page.getByRole('tab', { name: 'ピッチ' }).click();
  await page.getByRole('button', { name: '戦術盤を開く' }).click();
  await page.getByRole('button', { name: 'チームA 1', exact: true }).waitFor();
  await page.getByRole('button', { name: '戦術矢印1', exact: true }).waitFor();
  console.log(
    'Tactical board: local model, partial calibration, safe delete/undo, PNG and reload passed',
  );
} catch (error) {
  console.error(error);
  console.error(diagnostics);
  console.error('HTTP requests:', JSON.stringify(remote));
  console.error(
    'Active requests:',
    JSON.stringify(
      [...pending].map((request) => ({
        url: request.url(),
        type: request.resourceType(),
      })),
    ),
  );
  throw error;
} finally {
  try {
    await finishDesktop(app, async () => {
      // app.exit can destroy the transport before evaluate resolves. Require
      // the actual clean child exit before removing its profile in either case.
      const closed = once(app, 'close');
      await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
      await closed;
    }, line => {
      if (process.argv.includes('--report-exit-phase')) writeSync(3, line + '\n');
    });
  } finally {
    await fs.rm(work, { recursive: true, force: true });
  }
}
