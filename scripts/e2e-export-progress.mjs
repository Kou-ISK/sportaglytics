import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { fixtureH264Encoder } from './e2e-platform.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { _electron as electron } from 'playwright';

const { ffmpegPath } = await import('./media-tool-paths.mjs');
const workPath = await fs.mkdtemp(
  path.join(os.tmpdir(), 'sportaglytics-export-日本語 #50%-'),
);
const profilePath = path.join(workPath, 'profile');
const sourcePath = path.join(workPath, 'source.mp4');
const outputPath = path.join(workPath, 'output');
await fs.mkdir(outputPath);

execFileSync(ffmpegPath, [
  '-hide_banner',
  '-loglevel',
  'error',
  '-f',
  'lavfi',
  '-i',
  'testsrc2=size=1280x720:rate=30:duration=30',
  '-f',
  'lavfi',
  '-i',
  'sine=frequency=880:sample_rate=48000:duration=30',
  '-c:v',
  fixtureH264Encoder,
  '-b:v',
  '8M',
  '-pix_fmt',
  'yuv420p',
  '-c:a',
  'aac',
  '-shortest',
  '-y',
  sourcePath,
]);

const electronApp = await electron.launch(
  getElectronLaunchOptions(profilePath),
);
// Collect only synthetic timings. All original deadlines and assertions remain in place.
await electronApp.evaluate(async (_, {root, inject}) => {
  let delayed = false;
  const fs = process.getBuiltinModule('fs/promises');
  const { monitorEventLoopDelay } = process.getBuiltinModule('perf_hooks');
  const latency = monitorEventLoopDelay({resolution: 20});
  latency.enable();
  const counters = {};
  for (const name of ['lstat', 'statfs', 'stat']) {
    const original = fs[name];
    const samples = { count: 0, inFlight: 0, maxMs: 0, overTwoSeconds: 0 };
    counters[name] = samples;
    fs[name] = async (...args) => {
      if (typeof args[0] !== 'string' || !args[0].startsWith(root)) return original(...args);
      const start = performance.now();
      samples.inFlight++;
      try {
        const result = await original(...args);
        if (inject && !delayed && name === 'lstat' && result.isFile() &&
            args[0].includes('.sportag-export-')) {
          delayed = true;
          await new Promise(resolve => setTimeout(resolve, 2400));
        }
        return result;
      }
      finally {
        const elapsed = performance.now() - start;
        samples.count++;
        samples.inFlight--;
        samples.maxMs = Math.max(samples.maxMs, Math.round(elapsed));
        if (elapsed > 2000) samples.overTwoSeconds++;
      }
    };
  }
  globalThis.exportStats = () => ({ ...counters, delayed, maximumEventLoopDelayMs: Math.round(latency.max/1e6) });
}, {root:workPath, inject:process.argv.includes('--delay-probe')});
let nativeDiagnostics = '';
electronApp.process().stderr?.on('data', (data) => {
  nativeDiagnostics = (nativeDiagnostics + data.toString()).slice(-64 * 1024);
});

try {
  const mainPage = await electronApp.firstWindow();
  await mainPage.evaluate(() => {
    localStorage.setItem('sportaglytics-onboarding-completed', 'true');
  });
  await mainPage.reload();
  await mainPage.getByText('新しいパッケージを作成', { exact: true }).waitFor();

  const progressWindowPromise = electronApp.waitForEvent('window', {
    timeout: 10_000,
  });
  await mainPage.evaluate(
    ({ source, output }) => {
      globalThis.__exportResult = undefined;
      void window.electronAPI
        .exportClipsWithOverlay?.({
          progressId: 'e2e-export-progress',
          sourcePath: source,
          mode: 'single',
          exportMode: 'single',
          angleOption: 'single',
          outputDir: output,
          outputFileName: 'progress-test',
          clips: [
            {
              id: 'progress-clip',
              actionName: '得点シーン #1 — 日本語字幕',
              startTime: 0,
              endTime: 30,
            },
          ],
          overlay: {
            enabled: true,
            showActionName: true,
            showActionIndex: false,
            showLabels: false,
            showMemo: false,
          },
        })
        .then((result) => {
          globalThis.__exportResult = result;
        });
    },
    { source: sourcePath, output: outputPath },
  );

  const progressPage = await progressWindowPromise;
  await progressPage.getByText('映像を書き出し中').waitFor({
    timeout: 10_000,
  });
  const focusedUrlAtStart = await electronApp.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getFocusedWindow()?.webContents.getURL(),
  );
  assert.ok(
    !focusedUrlAtStart?.endsWith('#/export-progress'),
    'the progress window must not take focus when export starts',
  );

  await mainPage.getByText('新しいパッケージを作成', { exact: true }).click();
  await mainPage
    .getByRole('textbox', { name: 'パッケージ', exact: true })
    .waitFor({ timeout: 5_000 });
  await mainPage.waitForTimeout(800);
  const focusedUrlAfterProgressUpdate = await electronApp.evaluate(
    ({ BrowserWindow }) =>
      BrowserWindow.getFocusedWindow()?.webContents.getURL(),
  );
  assert.ok(
    !focusedUrlAfterProgressUpdate?.endsWith('#/export-progress'),
    'progress updates must not steal focus from the main window',
  );

  const observedPercentages = [];
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    // Read one DOM commit. Two Playwright calls can straddle the final
    // render and pair an intermediate percentage with the completed heading.
    const sample = await progressPage.getByTestId('export-progress-percent')
      .evaluate((element) => ({
        percentage: Number.parseInt(element.textContent ?? '', 10),
        completed: Array.from(element.ownerDocument.querySelectorAll('h6'))
          .some((heading) => heading.textContent === '書き出し完了'),
      }));
    if (Number.isFinite(sample.percentage)) observedPercentages.push(sample.percentage);
    if (sample.completed) {
      assert.equal(sample.percentage, 100);
      break;
    }
    await progressPage.waitForTimeout(100);
  }

  await progressPage.getByText('書き出し完了').waitFor({ timeout: 5_000 });
  const closeButtonVisible = await progressPage
    .getByRole('button', { name: '閉じる', exact: true })
    .evaluate(
      (button) => button.getBoundingClientRect().bottom <= window.innerHeight,
    );
  assert.ok(
    closeButtonVisible,
    'the completed export close button must fit the initial window',
  );
  const completedBarRatio = await progressPage
    .getByTestId('export-progress-bar')
    .evaluate((element) => {
      const track = element.getBoundingClientRect();
      const bar = element
        .querySelector('.MuiLinearProgress-bar')
        ?.getBoundingClientRect();
      return bar && track.width > 0 ? bar.width / track.width : 0;
    });
  const exportResult = await mainPage.evaluate(() => globalThis.__exportResult);
  assert.equal(exportResult?.success, true, exportResult?.error);
  assert.ok(
    observedPercentages.some((value) => value > 0 && value < 100),
    `real FFmpeg progress must include an intermediate value: ${observedPercentages.join(', ')}`,
  );
  assert.ok(
    observedPercentages.every(
      (value, index) => index === 0 || value >= observedPercentages[index - 1],
    ),
    `progress must be monotonic: ${observedPercentages.join(', ')}`,
  );
  assert.equal(observedPercentages.at(-1), 100);
  assert.ok(
    completedBarRatio >= 0.99,
    `completed progress bar must immediately be full width: ${completedBarRatio}`,
  );
  assert.ok(
    (await fs.readdir(outputPath)).some((name) => name.endsWith('.mp4')),
    'exported video must be written',
  );

  const screenshotDirectory = process.env.E2E_SCREENSHOT_DIR;
  if (screenshotDirectory) {
    await fs.mkdir(screenshotDirectory, { recursive: true });
    await mainPage.screenshot({
      path: path.join(screenshotDirectory, 'export-main-operable.png'),
    });
    await progressPage.screenshot({
      path: path.join(screenshotDirectory, 'export-progress-completed.png'),
    });
  }
  console.log('Non-modal export progress E2E passed');

  const preflightDir = path.join(workPath, 'preflight-output');
  await fs.mkdir(preflightDir);
  const runExport = (missing) =>
    mainPage.evaluate(
      async ({ source, output, missing }) =>
        window.electronAPI.exportClipsWithOverlay({
          sourcePath: source,
          outputDir: output,
          outputFileName: 'repeat-review',
          mode: 'single',
          exportMode: 'perInstance',
          angleOption: 'single',
          clips: [
            { id: 'first', actionName: 'Review', startTime: 0, endTime: 0.5 },
            ...(missing
              ? [
                  {
                    id: 'later',
                    actionName: 'Review',
                    startTime: 0,
                    endTime: 0.5,
                    videoSource: `${source}.missing`,
                  },
                ]
              : []),
          ],
          overlay: {
            enabled: false,
            showActionName: false,
            showActionIndex: false,
            showLabels: false,
            showMemo: false,
          },
        }),
      { source: sourcePath, output: preflightDir, missing },
    );
  const missingResult = await runExport(true);
  assert.equal(missingResult.success, false);
  assert.match(missingResult.error, /映像を読み込めません/);
  assert.deepEqual(
    await fs.readdir(preflightDir),
    [],
    'even the valid first clip must not render when a later source is missing',
  );
  const firstResult = await runExport(false);
  assert.equal(firstResult.success, true, firstResult.error);
  const firstName = (await fs.readdir(preflightDir))[0];
  const firstBytes = await fs.readFile(path.join(preflightDir, firstName));
  const repeatResult = await runExport(false);
  assert.equal(repeatResult.success, true, repeatResult.error);
  assert.equal((await fs.readdir(preflightDir)).length, 2);
  assert.deepEqual(
    await fs.readFile(path.join(preflightDir, firstName)),
    firstBytes,
    'a repeated export must preserve the earlier video',
  );
  console.log(
    'Batch media preflight and repeated export preservation E2E passed',
  );
} catch (error) {
  console.error('Export native diagnostics:', nativeDiagnostics);
  for (const page of electronApp.windows()) {
    console.error(
      'Export window state:',
      page.url(),
      await page
        .locator('body')
        .innerText({ timeout: 1000 })
        .catch(() => 'unavailable'),
    );
    if (
      process.env.E2E_SCREENSHOT_DIR &&
      page.url().endsWith('#/export-progress')
    ) {
      await fs.mkdir(process.env.E2E_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(process.env.E2E_SCREENSHOT_DIR, 'export-failed.png'),
      });
    }
  }
  throw error;
} finally {
  const stats = await electronApp.evaluate(() => globalThis.exportStats());
  const files = await fs.readdir(outputPath, {withFileTypes:true});
  console.log('EXPORT_OBSERVATION '+ JSON.stringify({stats, publishedMp4:files.filter(f=>f.isFile()&&f.name.endsWith('.mp4')).length, stagingFolders:files.filter(f=>f.isDirectory()).length}));
  await electronApp.close().catch(() => undefined);
}
