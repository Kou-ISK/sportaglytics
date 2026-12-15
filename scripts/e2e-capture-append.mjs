import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import { join } from 'node:path';
import { _electron as electron } from 'playwright';
import { expect } from 'playwright/test';
import {
  getElectronLaunchOptions,
  observeElectronErrors,
} from './e2e-electron-launch.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';

const root = await fs.mkdtemp(
  join(await fs.realpath(os.tmpdir()), 'append-ui-'),
);
const pkg = join(root, 'Recorded.stpkg');
const profile = join(root, 'profile');
const camera = join(root, 'camera.y4m');
const config = join(pkg, '.metadata/config.json');
const timeline = join(pkg, 'timeline.json');
const read = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
const digest = async (file) =>
  createHash('sha256')
    .update(await fs.readFile(file))
    .digest('hex');
const button = (page, name) => page.getByRole('button', { name, exact: true });
let app;
const launch = async (extra = []) => {
  app = await electron.launch(getElectronLaunchOptions(profile, extra));
  app.context().setDefaultTimeout(20000);
  observeElectronErrors(app);
  return app.firstWindow();
};
const windowFor = async (fragment) => {
  const find = () => app.windows().find((p) => p.url().includes(fragment));
  await expect.poll(() => Boolean(find()), { timeout: 30000 }).toBe(true);
  return find();
};
const setup = async () => {
  const home = await launch([
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--use-file-for-fake-video-capture=' + camera,
  ]);
  await home.evaluate(() =>
    localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
  );
  await home.reload();
  await button(home, 'ライブキャプチャ').click();
  const panel = await windowFor('#/live-capture');
  await button(panel, '録画を開始').waitFor();
  return panel;
};
const segments = async (panel) => {
  // Await the IPC result on every poll; a pending Promise is itself truthy.
  await expect
    .poll(
      async () => {
        const state = await panel.evaluate(() =>
          window.electronAPI.liveCapture.getState(),
        );
        if (state?.phase === 'error') throw new Error(state.message);
        return state?.phase === 'recording' ? state.inputs[0].segmentCount : 0;
      },
      { timeout: 60000 },
    )
    .toBeGreaterThanOrEqual(3);
};
const quit = async () => {
  await app.evaluate(({ BrowserWindow }) => {
    for (const window of BrowserWindow.getAllWindows()) window.destroy();
  });
  await app.close();
  app = undefined;
};
try {
  execFileSync(ffmpegPath, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=640x360:rate=30',
    '-t',
    '2',
    '-pix_fmt',
    'yuv420p',
    '-f',
    'yuv4mpegpipe',
    camera,
  ]);
  const first = await setup();
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, pkg);
  await button(first, '録画を開始').click();
  await segments(first);
  const liveTimeline = await windowFor('#/timeline');
  await button(liveTimeline, '録画の操作').click();
  await button(first, '停止して保存').click();
  await first.getByText('録画を保存しました。', { exact: false }).waitFor();
  await quit();

  const before = await read(config);
  const old = before.angles[0].clips;
  assert.ok(old.length >= 3);
  const boundary = old.at(-1).timelineStartSeconds + old.at(-1).durationSeconds;
  await fs.writeFile(
    timeline,
    JSON.stringify({
      version: 2,
      rows: [{ id: 'row', name: 'Phase', color: '#123456' }],
      instances: [
        {
          id: 'event',
          actionName: 'Phase',
          startTime: 1,
          endTime: 2,
          memo: 'Keep this note',
          labels: [{ group: 'Result', name: 'Won' }],
        },
      ],
    }),
  );
  const preserved = [
    timeline,
    join(pkg, '.metadata/package-id.json'),
    ...old.map((clip) => join(pkg, clip.relativePath)),
  ];
  const hashes = () => Promise.all(preserved.map(digest));
  const initial = await hashes();
  const original = await digest(config);
  const second = await setup();
  await app.evaluate(({ dialog }, directory) => {
    let attempt = 0;
    dialog.showOpenDialog = async () => {
      attempt++;
      return {
        canceled: attempt === 1,
        filePaths:
          attempt === 1
            ? []
            : [attempt === 2 ? directory + '.missing.stpkg' : directory],
      };
    };
  }, pkg);
  const append = button(second, '既存の録画に追加');
  await append.click();
  await second.getByText(/追加をキャンセルしました/).waitFor();
  await append.click();
  await second.getByText(/追加を開始できません/).waitFor();
  assert.equal(await digest(config), original);
  await append.click();
  await segments(second);
  assert.equal(await digest(config), original);
  assert.ok(!app.windows().some((p) => p.url().includes('#/timeline')));
  await button(second, '停止して保存').click();
  await second.getByText(/末尾に追加しました/).waitFor({ timeout: 30000 });
  await quit();
  const after = await read(config);
  const clips = after.angles[0].clips;
  assert.ok(clips.length > old.length);
  assert.ok(clips.length - old.length >= 3);
  assert.deepEqual(clips.slice(0, old.length), old);
  assert.equal(clips[old.length].timelineStartSeconds, boundary);
  assert.equal(new Set(clips.map((c) => c.id)).size, clips.length);
  assert.equal(new Set(clips.map((c) => c.relativePath)).size, clips.length);
  assert.deepEqual(await hashes(), initial);
  const main = await launch([pkg]);
  const review = await windowFor('#/timeline');
  await review.getByTestId('timeline-instance-event').waitFor();
  await main.locator('#video_0 video').waitFor();
  await review.evaluate((time) => {
    window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time });
  }, boundary - 1.5);
  await main.waitForFunction((t) => {
    const video = document.querySelector('#video_0 video');
    return (
      video?.paused && !video.seeking && Math.abs(video.currentTime - t) < 0.1
    );
  }, boundary - 1.5);
  const frames = async () =>
    main
      .locator('#video_0 video')
      .evaluate((v) => v.getVideoPlaybackQuality().totalVideoFrames);
  await review.bringToFront();
  await review.keyboard.press('Space');
  await main.waitForFunction(
    (t) => document.querySelector('#video_0 video').currentTime > t,
    boundary,
  );
  const atBoundary = await frames();
  await main.waitForFunction((t) => {
    const video = document.querySelector('#video_0 video');
    return !video.paused && !video.error && video.currentTime > t;
  }, boundary + 1.5);
  assert.ok((await frames()) > atBoundary);
  console.log(
    'Append clips, boundary (s):',
    old.length,
    clips.length - old.length,
    boundary,
  );
  assert.deepEqual(await hashes(), initial);
  console.log(
    'Append passed: cancel, invalid target, preservation and cold boundary playback',
  );
} finally {
  await app?.close().catch(() => undefined);
  await fs.rm(root, { recursive: true, force: true });
}
