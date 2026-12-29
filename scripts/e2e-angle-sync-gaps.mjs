import { angleSession } from './e2e-angle-session.mjs';
import { finishFirstRun } from './e2e-document-lifecycle.mjs';
import { generateVideoInput } from './macos/release-video-input.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';
import { fixtureH264Encoder } from './e2e-platform.mjs';
import {
  getTimelineWindow,
  getSyncTimeline,
  seekSyncTime,
} from './e2e-angle-sync-workspace.mjs';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'angle-sync-gaps-'));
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
const launch = (args = []) =>
  electron.launch(getElectronLaunchOptions(path.join(dir, 'profile'), args));
try {
  const sources = ['A', 'C', 'D'].map((name, index) => {
    session.step('fixture');
    const dest = path.join(dir, `${name}.mp4`);
    generateVideoInput(ffmpegPath, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      `color=c=${['red', 'green', 'yellow'][index]}:s=160x90:r=25:d=${[30, 10, 5][index]}`,
      '-c:v',
      fixtureH264Encoder,
      '-pix_fmt',
      'yuv420p',
      '-y',
      dest,
    ], { timeout: 30000, killSignal: 'SIGKILL' });
    return dest;
  });
  session.step('launch');
  app = await launch();
  let page = await app.firstWindow();
  page.setDefaultTimeout(15000);
  await finishFirstRun(page);
  session.step('create');
  const created = await page.evaluate(
    ({ dir, sources }) =>
      window.electronAPI.createPackage(
        dir,
        'unequal-angles',
        [
          {
            id: 'one',
            name: 'Angle 1',
            clips: [
              {
                id: 'A',
                sourceKind: 'local',
                source: sources[0],
                gapBeforeSeconds: 0,
              },
            ],
          },
          {
            id: 'two',
            name: 'Angle 2',
            clips: sources.slice(1).map((source, i) => ({
              id: ['C', 'D'][i],
              sourceKind: 'local',
              source,
              gapBeforeSeconds: 0,
            })),
          },
        ],
        { team1Name: 'Red', team2Name: 'Blue' },
      ),
    { dir, sources },
  );
  let config = JSON.parse(
    await fs.readFile(created.metaDataConfigFilePath, 'utf8'),
  );
  assert.deepEqual(
    config.angles[1].clips.map((clip) => clip.timelineStartSeconds),
    [0, 10],
    'unsynchronized sources must be contiguous',
  );
  await quit('fixture-close');
  session.step('package');
  app = await launch([path.join(dir, 'unequal-angles.stpkg')]);
  page = await app.firstWindow();
  page.setDefaultTimeout(20000);
  await page.locator('#video_0 video').waitFor();
  // Startup can give the auxiliary window native focus. Use its real button.
  const startupTimeline = await getTimelineWindow(app);
  await startupTimeline
    .getByRole('button', { name: 'アングル同期', exact: true })
    .click();
  await page
    .getByLabel('アングル同期ワークスペース', { exact: true })
    .waitFor();
  session.step('synchronize');
  const timeline = await getSyncTimeline(app);
  timeline.setDefaultTimeout(20000);
  assert.equal(await page.getByRole('slider').count(), 0);
  await timeline.keyboard.press('Shift+1');
  await seekSyncTime(timeline, 26);
  await page.waitForFunction(() => {
    const video = document.querySelector('#sync_angle_0 video');
    return !video.seeking && Math.abs(video.currentTime - 26) < 0.001;
  });
  await timeline.keyboard.press('s');
  await timeline.getByLabel('Angle 1の同期点', { exact: true }).waitFor();
  await timeline.keyboard.press('Shift+2');
  // Selection and playback position reach the detached Timeline through IPC.
  await timeline.getByText('Angle 2', { exact: true }).waitFor();
  // The startup click leaves the pointer over Sync Point. Its interactive
  // tooltip covers the zero-second handle, including the tooltip's margin.
  await timeline
    .getByText('タグ付けしたプレーを、ここに集約', { exact: true })
    .hover();
  await timeline.getByRole('tooltip').waitFor({ state: 'hidden' });
  // Drag the existing timeline playhead; do not bypass the window command route.
  const handle = timeline.getByRole('slider', {
    name: 'タイムラインの再生位置',
  });
  await timeline.waitForFunction(() => {
    const slider = document.querySelector(
      '[role="slider"][aria-label="タイムラインの再生位置"]',
    );
    const origin = document.querySelector(
      '[data-testid="timeline-time-origin"]',
    );
    if (!slider || !origin) return false;
    const rect = slider.getBoundingClientRect();
    return (
      Math.abs(Number(slider.getAttribute('aria-valuenow'))) < 0.001 &&
      Math.abs(rect.x + rect.width / 2 - origin.getBoundingClientRect().x) <
        2 &&
      slider.contains(
        document.elementFromPoint(rect.x + rect.width / 2, rect.y + 8),
      )
    );
  });
  const firstClip = await timeline
    .getByTestId('timeline-time-origin')
    .boundingBox();
  const handleRect = await handle.boundingBox();
  await timeline.mouse.move(
    handleRect.x + handleRect.width / 2,
    handleRect.y + 8,
  );
  await timeline.mouse.down();
  await timeline.mouse.move(
    firstClip.x + (firstClip.width * 11) / 30,
    handleRect.y + 8,
    { steps: 8 },
  );
  await timeline.mouse.up();
  await timeline.waitForFunction(() => {
    const slider = document.querySelector(
      '[role="slider"][aria-label="タイムラインの再生位置"]',
    );
    return Math.abs(Number(slider?.getAttribute('aria-valuenow')) - 11) < 0.15;
  });
  await page.waitForFunction(() => {
    const v = document.querySelector('#sync_angle_1 video');
    return (
      /D\.mp4$/.test(v.currentSrc) &&
      !v.seeking &&
      Math.abs(v.currentTime - 1) < 0.15
    );
  });
  // Snap to a known frame after coarse dragging, using the timeline timecode and frame hotkeys.
  await seekSyncTime(timeline, 11);
  await page.waitForFunction(
    () =>
      Math.abs(document.querySelector('#sync_angle_1 video').currentTime - 1) <
      0.001,
  );
  await timeline.keyboard.press('ArrowRight');
  await page.waitForFunction(
    () =>
      Math.abs(
        document.querySelector('#sync_angle_1 video').currentTime - 1.0401,
      ) < 0.001,
  );
  await timeline.keyboard.press('ArrowLeft');
  await page.waitForFunction(
    () =>
      Math.abs(
        document.querySelector('#sync_angle_1 video').currentTime - 1.0001,
      ) < 0.001,
  );
  await timeline.keyboard.press('s');
  await timeline.getByLabel('Angle 2の同期点', { exact: true }).waitFor();
  await timeline
    .getByRole('button', { name: 'アングルを同期', exact: true })
    .click();
  await seekSyncTime(timeline, 15);
  await page.getByText('この位置に映像はありません', { exact: true }).waitFor();
  assert.equal(
    await page.locator('#sync_angle_1').isVisible(),
    false,
    'gap must not show a stale player frame',
  );
  await fs.mkdir('output/playwright', { recursive: true });
  await timeline.screenshot({
    path: 'output/playwright/angle-sync-unequal-timeline.png',
  });
  await page.screenshot({
    path: 'output/playwright/angle-sync-unequal-video.png',
  });
  session.step('save');
  await timeline
    .getByRole('button', { name: '保存して閉じる', exact: true })
    .click();
  await page.getByLabel('アングル同期ワークスペース', { exact: true })
    .waitFor({ state: 'hidden' });
  await page.locator('#video_0 video').waitFor();
  config = JSON.parse(
    await fs.readFile(created.metaDataConfigFilePath, 'utf8'),
  );
  assert.deepEqual(
    config.angles[1].clips.map((clip) => clip.timelineStartSeconds),
    [0, 25],
  );
  assert.equal(config.angles[0].clips.length, 1);
  const out = path.join(dir, 'export');
  await fs.mkdir(out);
  session.step('export');
  const result = await page.evaluate(
    ({ created, out }) =>
      window.electronAPI.exportClipsWithOverlay({
        sourcePath: created.angles[0].absolutePath,
        sourcePath2: created.angles[1].absolutePath,
        mode: 'dual',
        angleOption: 'multi',
        exportMode: 'perInstance',
        outputDir: out,
        outputFileName: 'gap-check',
        clips: [{ id: 'gap', actionName: 'gap', startTime: 0, endTime: 30 }],
        overlay: {
          enabled: false,
          showActionName: false,
          showActionIndex: false,
          showLabels: false,
          showMemo: false,
        },
      }),
    { created, out },
  );
  assert.equal(result.success, true, result.error);
  const output = path.join(
    out,
    (await fs.readdir(out)).find((name) => name.endsWith('.mp4')),
  );
  session.step('pixels');
  const pixel = (time, x) => [
    ...execFileSync(ffmpegPath, [
      '-v',
      'error',
      '-ss',
      String(time),
      '-i',
      output,
      '-vf',
      `format=rgb24,crop=1:1:${x}:45`,
      '-frames:v',
      '1',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1',
    ], { timeout: 15000, killSignal: 'SIGKILL' }),
  ];
  for (const time of [10.1, 15, 24.9]) {
    assert.ok(
      pixel(time, 200).every((value) => value < 10),
      'only the missing angle is black',
    );
    assert.ok(
      pixel(time, 40)[0] > 240,
      'angle 1 continues through the missing interval',
    );
  }
  assert.ok(pixel(9, 200)[1] > 110);
  assert.ok(pixel(26, 200)[0] > 240 && pixel(26, 200)[1] > 240);
  await quit('package-close');
  session.step('reopen');
  app = await launch([path.join(dir, 'unequal-angles.stpkg')]);
  page = await app.firstWindow();
  page.setDefaultTimeout(20000);
  await page.locator('#video_0 video').waitFor();
  // At window creation the Timeline may still have an empty URL. Observe
  // the existing target through navigation as well as newly opened ones.
  const normalTimeline = await getTimelineWindow(app);
  normalTimeline.setDefaultTimeout(15000);
  session.step('review');
  await normalTimeline
    .getByRole('slider', { name: 'タイムラインの再生位置' })
    .waitFor();
  await normalTimeline.evaluate(() =>
    window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time: 15 }),
  );
  await page.locator('#video_1').waitFor({ state: 'detached' });
  await page.waitForFunction(
    () =>
      Math.abs(document.querySelector('#video_0 video').currentTime - 15) < 0.1,
  );
  await normalTimeline.evaluate(() =>
    window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time: 26 }),
  );
  await page.waitForFunction(() => {
    const v = document.querySelector('#video_1 video');
    return (
      v && /D\.mp4$/.test(v.currentSrc) && Math.abs(v.currentTime - 1) < 0.1
    );
  });
  console.log(
    'Unequal clip counts, timeline playhead drag, cross-window frame shortcuts, contiguous import, 10–25 second gap, save/reopen and exported pixels passed',
  );
} catch (error) {
  session.failed();
  console.error('Angle sync gaps failed:', error);
  try {
    if (app)
      for (const page of app.windows()) {
        if (page.url().includes('#/timeline')) {
          console.log(await page.locator('body').innerText());
          console.log(
            'Timeline time',
            await page
              .getByRole('textbox', { name: '再生タイムコード' })
              .evaluateAll((inputs) => inputs.map((input) => input.value)),
          );
        } else {
          console.log(
            'Synthetic media',
            await page.evaluate(() =>
              [...document.querySelectorAll('video')].map((v) => ({
                source: v.currentSrc.split(/[\\/]/).pop(),
                time: v.currentTime,
                seeking: v.seeking,
                ready: v.readyState,
              })),
            ),
          );
        }
      }
  } catch (diagnosticError) {
    console.error('Could not collect angle sync diagnostics:', diagnosticError);
  }
  throw error;
} finally {
  session.stop();
  if (app) await quit('final-close');
  await fs.rm(dir, { recursive: true, force: true });
}
