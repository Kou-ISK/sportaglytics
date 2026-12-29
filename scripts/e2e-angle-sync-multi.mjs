import { angleSession } from './e2e-angle-session.mjs';
import { finishFirstRun } from './e2e-document-lifecycle.mjs';
import { generateVideoInput } from './macos/release-video-input.mjs';
import {
  getSyncTimeline,
  getTimelineWindow,
  restoreAngleWindow,
} from './e2e-angle-sync-workspace.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';
import { fixtureH264Encoder, primaryModifier } from './e2e-platform.mjs';
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'angle-sync-multi-'));
let app;
const session = angleSession(() => app);
async function quit(phase) {
  try {
    await session.close(phase);
  } finally {
    // Never dispatch a second quit on a failed close.
    app = undefined;
  }
}
let page;
let stage = 'fixture';
let angleCount;
const screenshotDir = process.env.E2E_SCREENSHOT_DIR || 'output/playwright';
try {
  session.step('fixture');
  const source = path.join(dir, 'variable-frames.mp4');
  generateVideoInput(ffmpegPath, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=160x90:r=50:d=3',
    '-vf',
    "select='if(lt(t,1),not(mod(n,2)),1)',setpts=PTS+5/TB",
    '-fps_mode',
    'vfr',
    '-c:v',
    fixtureH264Encoder,
    // This fixture tests exact VFR timestamps, not long-GOP decode performance.
    // Keep every frame independently seekable, including its nonzero start PTS.
    '-g',
    '1',
    '-pix_fmt',
    'yuv420p',
    '-y',
    source,
  ], { timeout: 30000, killSignal: 'SIGKILL' });
  session.step('launch');
  app = await electron.launch(
    getElectronLaunchOptions(path.join(dir, 'profile')),
  );
  page = await app.firstWindow();
  page.setDefaultTimeout(15000);
  await finishFirstRun(page);
  session.step('create');
  const frameWindow = await page.evaluate(
    (source) => window.electronAPI.readMediaFrameWindow(source, 6),
    source,
  );
  assert.ok(
    Math.abs(frameWindow.times[0] - 5) < 0.001,
    'frame timestamps keep the same media clock as the browser',
  );
  assert.ok(
    frameWindow.times.some(
      (time, i) =>
        i && Math.abs(time - frameWindow.times[i - 1] - 0.04) < 0.001,
    ),
  );
  assert.ok(
    frameWindow.times.some(
      (time, i) =>
        i && Math.abs(time - frameWindow.times[i - 1] - 0.02) < 0.001,
    ),
  );
  for (const count of [3, 4]) {
    await page.evaluate(
      async ({ dir, source, count }) =>
        window.electronAPI.createPackage(
          dir,
          `angles-${count}`,
          Array.from({ length: count }, (_, i) => ({
            id: `angle-${i}`,
            name: `Angle ${i + 1}`,
            clips: [
              {
                id: `source-${i}`,
                source,
                sourceKind: 'local',
                gapBeforeSeconds: 0,
              },
            ],
          })),
          { team1Name: 'Red', team2Name: 'Blue' },
        ),
      { dir, source, count },
    );
  }
  await quit('fixture-close');
  for (const count of [3, 4]) {
    angleCount = count;
    session.step(count === 3 ? 'three' : 'four');
    stage = 'launch';
    app = await electron.launch(
      getElectronLaunchOptions(path.join(dir, 'profile'), [
        path.join(dir, `angles-${count}.stpkg`),
      ]),
    );
    page = await app.firstWindow();
    page.setDefaultTimeout(15000);
    await page.locator('#video_0 video').waitFor();
    stage = 'initial-paused-decode';
    await page.waitForFunction((count) => {
      const videos = [...document.querySelectorAll('video')];
      return (
        videos.length === count &&
        videos.every((video) => video.readyState >= 2 && !video.seeking)
      );
    }, count);
    // The first video can appear before the auxiliary Timeline opens and takes
    // native focus. Finish that startup before focusing the shortcut's owner.
    const normalTimeline = await getTimelineWindow(app);
    stage = 'startup-timeline';
    await normalTimeline
      .getByRole('button', { name: 'アングル同期', exact: true })
      .waitFor();
    stage = 'startup-video-focus';
    await restoreAngleWindow(app, page);
    await (await app.browserWindow(page)).evaluate((window) => window.focus());
    await page.waitForFunction(() => document.hasFocus());
    console.log(`${count}-angle startup Timeline ready; video window focused`);
    stage = 'enter-sync';
    await page.keyboard.press(`${primaryModifier}+Shift+T`);
    session.step('synchronize');
    const timeline = await getSyncTimeline(app);
    await page.waitForFunction((count) => {
      const surface = document.querySelector('[data-video-aspect-surface]');
      const rect = surface.getBoundingClientRect();
      return (
        surface.querySelectorAll('video').length === count &&
        Math.abs(rect.width / rect.height - 16 / 9) < 0.025
      );
    }, count);
    assert.equal(await page.getByRole('combobox').count(), 0);
    for (let index = 0; index < count; index++) {
      stage = `sync-angle-${index + 1}`;
      await timeline.keyboard.press(`Shift+${index + 1}`);
      const input = timeline.getByRole('textbox', { name: '再生タイムコード' });
      await input.fill('6.08');
      await input.press('Enter');
      await page.waitForFunction((index) => {
        const video = document.querySelector(`#sync_angle_${index} video`);
        return (
          video.readyState >= 2 &&
          !video.seeking &&
          Math.abs(video.currentTime - 6.08) < 0.001
        );
      }, index);
      if (index === 0) {
        await timeline
          .getByRole('button', { name: '1コマ進む', exact: true })
          .click();
        await page.waitForFunction(
          () =>
            Math.abs(
              document.querySelector('#sync_angle_0 video').currentTime -
                6.1001,
            ) < 0.001,
        );
        await timeline.keyboard.press('ArrowLeft');
        await page.waitForFunction(
          () =>
            Math.abs(
              document.querySelector('#sync_angle_0 video').currentTime -
                6.0801,
            ) < 0.001,
        );
      }
      await timeline
        .getByRole('button', { name: '同期点を設定', exact: true })
        .click();
      await timeline
        .getByLabel(`Angle ${index + 1}の同期点`, { exact: true })
        .waitFor();
    }
    await timeline.keyboard.press(`Shift+${count}`);
    await timeline
      .getByRole('button', { name: 'アングルを同期', exact: true })
      .click();
    const save = timeline.getByRole('button', {
      name: '保存して閉じる',
      exact: true,
    });
    const rect = await save.boundingBox();
    const height = await timeline.evaluate(() => innerHeight);
    assert.ok(rect.y + rect.height <= height);
    await fs.mkdir(screenshotDir, { recursive: true });
    await page.screenshot({
      path: path.join(screenshotDir, `angle-sync-${count}-angles.png`),
    });
    session.step('save');
    stage = 'save';
    await save.click();
    await page
      .getByLabel('アングル同期ワークスペース', { exact: true })
      .waitFor({ state: 'hidden' });
    const config = JSON.parse(
      await fs.readFile(
        path.join(dir, `angles-${count}.stpkg`, '.metadata', 'config.json'),
        'utf8',
      ),
    );
    assert.deepEqual(config.syncData.angleOffsets, Array(count).fill(0));
    await quit('package-close');
  }
  console.log(
    '3/4-angle layout, sync points and variable frame timestamps passed',
  );
} catch (error) {
  session.failed();
  console.error(
    'Multi-angle synchronization failed:',
    { angleCount, stage },
    error,
  );
  if (app) {
    const timeline = app
      .windows()
      .find((item) => item.url().includes('#/timeline'));
    if (timeline) {
      console.log(
        'Timeline input state:',
        await timeline
          .evaluate(() => ({
            focused: document.hasFocus(),
            visibility: document.visibilityState,
            activeElement: document.activeElement?.outerHTML.slice(0, 500),
            input: document.querySelector(
              'input[aria-label="再生タイムコード"]',
            )?.outerHTML,
            text: document.body.innerText,
          }))
          .catch((diagnosticError) => String(diagnosticError)),
      );
    }
    await fs.mkdir(screenshotDir, { recursive: true });
    for (const [name, target] of [
      ['video', page],
      ['timeline', timeline],
    ]) {
      if (!target) continue;
      await target
        .screenshot({
          path: path.join(
            screenshotDir,
            `angle-sync-${angleCount}-failure-${name}.png`,
          ),
          timeout: 5000,
        })
        .catch((diagnosticError) =>
          console.error('Screenshot unavailable:', String(diagnosticError)),
        );
    }
    console.log(
      await app.evaluate(({ BrowserWindow, screen }) =>
        BrowserWindow.getAllWindows().map((w) => ({
          title: w.getTitle(),
          url: w.webContents.getURL(),
          focused: w.isFocused(),
          bounds: w.getBounds(),
          content: w.getContentBounds(),
          minimum: w.getMinimumSize(),
          maximized: w.isMaximized(),
          display: screen.getDisplayMatching(w.getBounds()).workArea,
        })),
      ),
    );
    console.log(
      await page.evaluate(() => ({
        focused: document.hasFocus(),
        width: innerWidth,
        height: innerHeight,
        surface: document
          .querySelector('[data-video-aspect-surface]')
          ?.getBoundingClientRect()
          .toJSON(),
        videos: document.querySelectorAll('[data-video-aspect-surface] video')
          .length,
      })),
    );
    console.log(
      await page.evaluate(() =>
        [...document.querySelectorAll('video')].map((v) => ({
          time: v.currentTime,
          duration: v.duration,
          ready: v.readyState,
          seeking: v.seeking,
          start: v.seekable.length ? v.seekable.start(0) : null,
          end: v.seekable.length ? v.seekable.end(v.seekable.length - 1) : null,
        })),
      ),
    );
  }
  throw error;
} finally {
  session.stop();
  if (app) await quit('final-close');
  await fs.rm(dir, { recursive: true, force: true });
}
