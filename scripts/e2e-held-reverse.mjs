import assert from 'node:assert/strict';
import { generateVideoInput } from './macos/release-video-input.mjs';
import fs from 'node:fs/promises';
import { writeSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { getTimelineWindow } from './e2e-angle-sync-workspace.mjs';
import { fixtureH264Encoder, primaryModifier } from './e2e-platform.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';
import { exerciseLowRateReverse } from './e2e-low-rate-reverse.mjs';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sportaglytics-reverse-'));
const pkg = path.join(dir, 'Synthetic.stpkg');
const movie = path.join(pkg, 'videos', 'angle.mp4');
const duration = 36;
let app;
const longGop = process.argv.includes('--long-gop');
let phase;
let started;
let deadline;
let sample;
let observedPage;

// Fixed phase names and bounded media state only. Keep logging off the input
// path while keys are held, and outlive unresponsive Playwright transports.
function evidence(result, state = '') {
  if (!longGop) return;
  const elapsed = Math.min(999999, Math.round(performance.now() - started));
  if (process.argv.includes('--report-reverse-phases') && !state)
    writeSync(3, phase + ' ' + result + ' ms=' + elapsed + '\n');
  writeSync(1, 'HELD-REVERSE ' + phase + ' ' + result + ' elapsed_ms=' + elapsed + state + '\n');
}

function stage(name, page, timeout = 45000) {
  if (!longGop) return;
  clearTimeout(deadline);
  clearTimeout(sample);
  phase = name;
  observedPage = page;
  started = performance.now();
  evidence('START');
  sample = setTimeout(() => {
    evidence('PENDING');
    if (!page) return;
    // Do not await or depend on a hung renderer for the failure deadline.
    void page.evaluate(() => {
      const v = document.querySelector('#video_0 video') ?? document.querySelector('video');
      if (!v) return [];
      return [v.readyState, Number(v.paused), Number(v.seeking),
        Math.round(v.currentTime * 1000), Math.round(v.playbackRate * 100),
        Math.round((window.lastPresented ?? window.playlistFrames?.at(-1)) * 1000)];
    }).then(values => {
      if (phase !== name) return;
      if (!values.length) return evidence('NO_VIDEO');
      const fields = ['ready', 'paused', 'seeking', 'time_ms', 'rate_x100', 'presented_ms'];
      evidence('MEDIA', fields.map((field, i) => ' ' + field + '=' +
        (Number.isInteger(values[i]) && values[i] >= 0 && values[i] < 1000000
          ? values[i] : 'unknown')).join(''));
    }, () => { if (phase === name) evidence('UNAVAILABLE'); });
  }, 10000);
  deadline = setTimeout(() => {
    evidence('TIMEOUT');
    // Only the Playwright child launched with this fixture's isolated profile.
    const child = app?.process();
    if (child && child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
    process.exit(1);
  }, timeout);
}

function failure(error) {
  if (!longGop) throw error;
  process.exitCode = 1;
  evidence(error?.name === 'TimeoutError' ? 'TIMEOUT' :
    error?.code === 'ERR_ASSERTION' ? 'ASSERT' : 'FAIL');
}

try {
  stage('fixture', undefined, 180000);
  await fs.mkdir(path.dirname(movie), { recursive: true });
  await fs.mkdir(path.join(pkg, '.metadata'));
  // Use the same verified synthetic bytes for source and signed playback.
  // The two invocations have distinct recipes (resolution, frame rate).
  generateVideoInput(ffmpegPath, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    longGop
      ? 'testsrc2=size=1920x1080:rate=60000/1001:duration=36'
      : 'testsrc2=size=640x360:rate=60:duration=36',
    '-c:v',
    fixtureH264Encoder,
    '-g',
    '180',
    '-pix_fmt',
    'yuv420p',
    movie,
  ], longGop ? { timeout: 180000, killSignal: 'SIGKILL', stdio: 'pipe' } : {});
  const metadata = { sourceKind: 'local', relativePath: 'videos/angle.mp4' };
  await fs.writeFile(
    path.join(pkg, '.metadata/config.json'),
    JSON.stringify({
      packageFormatVersion: 1,
      primaryAngleId: 'angle',
      angles: [
        {
          ...metadata,
          id: 'angle',
          name: 'Angle',
          clips: [
            {
              ...metadata,
              id: 'clip',
              timelineStartSeconds: 0,
              durationSeconds: duration,
              gapBeforeSeconds: 0,
            },
          ],
        },
      ],
    }),
  );
  await fs.writeFile(
    path.join(pkg, 'timeline.json'),
    JSON.stringify({
      version: 2,
      rows: [{ id: 'row', name: 'Review', color: '#336699' }],
      instances: [
        {
          id: 'scene',
          actionName: 'Review',
          startTime: 16,
          endTime: 32,
          labels: [],
        },
      ],
    }),
  );
  stage('launch');
  app = await electron.launch(
    getElectronLaunchOptions(path.join(dir, 'profile'), [pkg]),
  );
  stage('first-window');
  const main = await app.firstWindow();
  stage('timeline-ready', main);
  const timeline = await getTimelineWindow(app);
  const video = main.locator('#video_0 video');
  await video.waitFor();
  await timeline.getByTestId('timeline-instance-scene').waitFor();

  // Observe compositor PTS across the real Timeline window and package owner.
  await video.evaluate((v) => {
    window.reverseFrames = [];
    window.fastFrames = [];
    window.reverseStarts = [];
    window.addEventListener('video-seek-start', ({ detail }) => {
      if (detail?.reverse)
        window.reverseStarts.push({
          requested: detail.time,
          visible: window.lastPresented,
        });
    });
    const observe = (_, metadata) => {
      window.lastPresented = metadata.mediaTime;
      window.reverseFrames.push(metadata.mediaTime);
      if (v.playbackRate === 6 && !v.paused)
        window.fastFrames.push(metadata.mediaTime);
      v.requestVideoFrameCallback(observe);
    };
    v.requestVideoFrameCallback(observe);
  });
  const timeSlider = timeline.getByTestId('timeline-time-origin');
  const bounds = await timeSlider.boundingBox();
  assert(bounds);
  const seekFromRuler = async (position) => {
    // The draggable playhead overlaps the ruler. Use the actual pointer target
    // and verify the decoded destination across the two application windows.
    await timeline.mouse.click(
      bounds.x + bounds.width * position,
      bounds.y + 6,
    );
    await main.waitForFunction((target) => {
      const v = document.querySelector('#video_0 video');
      return (
        v.readyState >= 2 &&
        !v.seeking &&
        Math.abs(v.currentTime - target) < 0.3 &&
        Math.abs(window.lastPresented - target) < 0.3
      );
    }, duration * position);
  };
  for (const [index, position] of [0.78, 0.46].entries()) {
    stage('ruler-seek-' + index, main);
    await seekFromRuler(position);
    stage('ruler-reverse-' + index, main);
    const before = await main.evaluate(() => {
      window.reverseFrames.length = 0;
      return window.lastPresented;
    });
    await timeline.evaluate(() => document.activeElement?.blur());
    await timeline.keyboard.down(primaryModifier);
    try {
      await timeline.keyboard.down('ArrowLeft');
      await main.waitForFunction(
        (from) => window.reverseFrames.some((pts) => pts < from - 0.04),
        before,
        { timeout: 4500 },
      );
      const first = await main.evaluate(
        (from) => window.reverseFrames.find((pts) => pts < from - 0.04),
        before,
      );
      assert(
        first >= before - 0.65,
        'rewind starts at the displayed ruler position',
      );
    } finally {
      await timeline.keyboard.up('ArrowLeft');
      await timeline.keyboard.up(primaryModifier);
    }
    stage('ruler-release-' + index, main);
    await main.waitForFunction(() => {
      const v = document.querySelector('#video_0 video');
      return v.paused && !v.seeking;
    });
  }
  console.log(
    'Timeline: immediate reverse from two displayed ruler seeks passed',
  );
  for (const [index, position] of [0.7, 0.32].entries()) {
    stage('timeline-seek-' + index, main);
    await seekFromRuler(position);
    stage('timeline-play-' + index, main);
    await timeline.evaluate(() => document.activeElement?.blur());
    if (await video.evaluate((v) => v.paused))
      await timeline.keyboard.press('Space');
    await main.waitForFunction(() => {
      const v = document.querySelector('#video_0 video');
      return !v.paused && v.playbackRate === 1;
    });
    stage('timeline-fast-' + index, main);
    await main.evaluate(() => {
      window.fastFrames.length = 0;
    });
    await timeline.keyboard.down('Alt');
    try {
      await timeline.keyboard.down('ArrowRight');
      await main.waitForFunction(() => {
        const v = document.querySelector('#video_0 video');
        return (
          !v.paused && v.playbackRate === 6 && window.fastFrames.length >= 3
        );
      });
    } finally {
      await timeline.keyboard.up('ArrowRight');
      await timeline.keyboard.up('Alt');
    }
    stage('timeline-fast-release-' + index, main);
    await main.waitForFunction(() => {
      const v = document.querySelector('#video_0 video');
      return !v.paused && v.playbackRate === 1;
    });
    stage('timeline-reverse-' + index, main);
    const start = await video.evaluate((v) => {
      window.reverseStarts.length = 0;
      window.reverseFrames.length = 0;
      return v.currentTime;
    });
    await timeline.keyboard.down(primaryModifier);
    try {
      await timeline.keyboard.down('ArrowLeft');
      await main.waitForFunction(
        (from) => {
          const earlier = window.reverseFrames.filter(
            (pts) => pts < from - 0.05,
          );
          return (
            earlier.filter((pts, i) => i && pts < earlier[i - 1]).length >= 3
          );
        },
        start,
        { timeout: 4500 },
      );
    } finally {
      await timeline.keyboard.up('ArrowLeft');
      await timeline.keyboard.up(primaryModifier);
    }
    stage('timeline-reverse-release-' + index, main);
    const first = await main.evaluate(() => window.reverseStarts[0]);
    assert(
      first?.requested < first?.visible,
      'first reverse seek precedes the last presented image: ' + JSON.stringify(first),
    );
    await main.waitForFunction(() => {
      const v = document.querySelector('#video_0 video');
      return v.paused && !v.seeking;
    });
    stage('timeline-resume-' + index, main);
    await timeline.keyboard.press('Space');
    await main.waitForFunction(() => {
      const v = document.querySelector('#video_0 video');
      return !v.paused && v.playbackRate === 1;
    });
    stage('timeline-stop-' + index, main);
    await timeline.keyboard.press('Space');
    await main.waitForFunction(
      () => document.querySelector('#video_0 video').paused,
    );
  }
  stage('playlist-fixture');
  const playlist = path.join(dir, 'Synthetic.stpl');
  await fs.mkdir(playlist);
  await fs.writeFile(
    path.join(playlist, 'playlist.json'),
    JSON.stringify({
      id: 'review',
      name: 'Synthetic review',
      type: 'reference',
      createdAt: 1,
      updatedAt: 1,
      items: [
        {
          id: 'item',
          actionName: 'Review',
          timelineItemId: 'scene',
          startTime: 8,
          endTime: 32,
          addedAt: 1,
          videoSource: movie,
        },
      ],
    }),
  );
  stage('playlist-menu', main);
  const opened = app.waitForEvent('window', longGop ? { timeout: 30000 } : {});
  const menu = app.evaluate(({ BrowserWindow, Menu, dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
    const owner = BrowserWindow.getFocusedWindow();
    Menu.getApplicationMenu()
      .getMenuItemById('open-playlist-file')
      .click(undefined, owner);
  }, playlist).then(() => {
    // A late menu reply must not overwrite a failure/cleanup deadline.
    if (phase === 'playlist-menu') stage('playlist-window', main);
  });
  const [list] = await Promise.all([opened, menu]);
  stage('playlist-video', list);
  const picture = list.locator('video').first();
  await picture.waitFor();
  await picture.evaluate((v) => {
    window.playlistFrames = [];
    const observe = (_, frame) => {
      window.playlistFrames.push(frame.mediaTime);
      v.requestVideoFrameCallback(observe);
    };
    v.requestVideoFrameCallback(observe);
  });
  const revealControls = async () => {
    const box = await picture.boundingBox();
    assert(box);
    await list.mouse.move(box.x + 16, box.y + 16);
    await list.mouse.move(box.x + 20, box.y + 20);
  };
  stage('playlist-slider-ready', list);
  await revealControls();
  const slider = list.getByRole('slider', { name: '映像の再生位置' });
  await slider.waitFor();
  const track = slider.locator(
    'xpath=ancestor::*[contains(@class,"MuiSlider-root")][1]',
  );
  for (const [index, fraction] of [0.7, 0.3, 0.8].entries()) {
    stage('playlist-slider-click-' + index, list);
    await revealControls();
    const rect = await track.boundingBox();
    assert(rect);
    const target = 8 + 24 * fraction;
    await list.evaluate(() => {
      window.playlistFrames.length = 0;
    });
    await track.click({
      position: { x: rect.width * fraction, y: rect.height / 2 },
    });
    stage('playlist-slider-seek-' + index, list);
    await list.waitForFunction((time) => {
      const v = document.querySelector('video');
      return (
        !v.seeking &&
        Math.abs(v.currentTime - time) < 0.4 &&
        v.readyState >= 2 &&
        window.playlistFrames.some((pts) => Math.abs(pts - time) < 0.4)
      );
    }, target);
    stage('playlist-reverse-' + index, list);
    await list.evaluate(() => {
      document.activeElement?.blur();
      window.playlistFrames.length = 0;
    });
    await list.keyboard.down(primaryModifier);
    try {
      await list.keyboard.down('ArrowLeft');
      await list.waitForFunction(
        (time) => {
          const v = document.querySelector('video');
          return (
            !v.seeking &&
            v.currentTime < time - 0.35 &&
            v.currentTime >= 8 &&
            window.playlistFrames.some((pts) => pts < time - 0.35 && pts >= 8)
          );
        },
        target,
        { timeout: 4500 },
      );
      const firstEarlier = await list.evaluate(
        (time) => window.playlistFrames.find((pts) => pts < time - 0.03),
        target,
      );
      // One scheduling tick can move at most 0.6 s at 6x. Starting at
      // the previous slider position would jump many seconds on this fixture.
      assert(
        firstEarlier >= target - 0.65,
        'rewind starts at the selected clip position',
      );
    } finally {
      await list.keyboard.up('ArrowLeft');
      await list.keyboard.up(primaryModifier);
    }
  }
  console.log(
    'Playlist: three slider seeks followed by reverse within the current item passed',
  );
  stage('playlist-close', list);
  await list.close();
  stage('timeline-return', main);
  await timeline.bringToFront();
  const unavailable =
    '逆再生の画像を確認できませんでした。映像を読み直して再試行してください。';
  assert.equal(
    await main.getByText(unavailable, { exact: true }).isVisible(),
    false,
  );

  stage('timeline-missing-image', main);
  // Withhold the DOM's presentation evidence only. The real timeout, error UI
  // and key release must still run, and must not report an unseen frame.
  await video.evaluate((v) => {
    v.requestVideoFrameCallback = () => 0;
  });
  await timeline.keyboard.down(primaryModifier);
  try {
    await timeline.keyboard.down('ArrowLeft');
    await main
      .getByText(unavailable, { exact: true })
      .waitFor({ timeout: 9000 });
  } finally {
    await timeline.keyboard.up('ArrowLeft');
    await timeline.keyboard.up(primaryModifier);
  }
  assert(await video.evaluate((v) => v.paused));
  console.log(
    'Timeline: repeated fast-forward, 6x reverse, release, resume and missing-image error passed',
  );
  stage('app-close');
  await app.close();
  app = undefined;
  for (const fps of [16, 4, 6]) {
    stage('low-rate-' + fps, undefined, 180000);
    await exerciseLowRateReverse(dir, pkg, fps);
  }
} catch (error) {
  failure(error);
  if (observedPage && longGop && process.argv.includes('--report-reverse-phases')) {
    // Inspect after the failure and key release. Never gate a key press, wait
    // for a new frame or use these values as alternative pass criteria.
    const state = await Promise.race([
      observedPage.evaluate(() => {
        const v = document.querySelector('#video_0 video') ?? document.querySelector('video');
        if (!v) return null;
        const frames = window.playlistFrames ?? window.reverseFrames ?? [];
        return [v.readyState, Number(v.seeking), Number(v.paused),
          Math.round(v.currentTime * 1000), Math.round(frames.at(-1) * 1000),
          window.reverseStarts?.length, frames.length];
      }).catch(() => null),
      new Promise(resolve => setTimeout(resolve, 500, null)),
    ]);
    if (state) {
      const names = ['ready', 'seeking', 'paused', 'time_ms', 'shown_ms', 'seeks', 'frames'];
      const fields = names.map((name, i) => name + '=' +
        (Number.isInteger(state[i]) && state[i] >= 0 && state[i] <= 999999 ? state[i] : 'unknown'));
      writeSync(3, 'AFTER ' + fields.join(' ') + '\n');
    }
  }
} finally {
  if (app && phase !== 'app-close') {
    stage('failure-close');
    try {
      await app.close();
    } catch (error) {
      failure(error);
    }
  }
  stage('cleanup');
  try {
    await fs.rm(dir, { recursive: true, force: true });
  } catch (error) {
    failure(error);
  }
  if (longGop) {
    if (process.exitCode) process.exit(1);
    stage('drain');
    sample.unref();
    deadline.unref();
    process.once('beforeExit', code => evidence(code ? 'FAIL' : 'PASS'));
  }
}
