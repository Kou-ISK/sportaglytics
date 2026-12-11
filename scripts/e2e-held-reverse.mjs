import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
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
try {
  await fs.mkdir(path.dirname(movie), { recursive: true });
  await fs.mkdir(path.join(pkg, '.metadata'));
  execFileSync(ffmpegPath, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    process.argv.includes('--long-gop')
      ? 'testsrc2=size=1920x1080:rate=60000/1001:duration=36'
      : 'testsrc2=size=640x360:rate=60:duration=36',
    '-c:v',
    fixtureH264Encoder,
    '-g',
    '180',
    '-pix_fmt',
    'yuv420p',
    movie,
  ]);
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
  app = await electron.launch(
    getElectronLaunchOptions(path.join(dir, 'profile'), [pkg]),
  );
  const main = await app.firstWindow();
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
  for (const position of [0.78, 0.46]) {
    await seekFromRuler(position);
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
    await main.waitForFunction(() => {
      const v = document.querySelector('#video_0 video');
      return v.paused && !v.seeking;
    });
  }
  console.log(
    'Timeline: immediate reverse from two displayed ruler seeks passed',
  );
  for (const position of [0.7, 0.32]) {
    await seekFromRuler(position);
    await timeline.evaluate(() => document.activeElement?.blur());
    if (await video.evaluate((v) => v.paused))
      await timeline.keyboard.press('Space');
    await main.waitForFunction(() => {
      const v = document.querySelector('#video_0 video');
      return !v.paused && v.playbackRate === 1;
    });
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
    await main.waitForFunction(() => {
      const v = document.querySelector('#video_0 video');
      return !v.paused && v.playbackRate === 1;
    });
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
    const first = await main.evaluate(() => window.reverseStarts[0]);
    assert(
      first?.requested < first?.visible,
      'first reverse seek precedes the last presented image: ' + JSON.stringify(first),
    );
    await main.waitForFunction(() => {
      const v = document.querySelector('#video_0 video');
      return v.paused && !v.seeking;
    });
    await timeline.keyboard.press('Space');
    await main.waitForFunction(() => {
      const v = document.querySelector('#video_0 video');
      return !v.paused && v.playbackRate === 1;
    });
    await timeline.keyboard.press('Space');
    await main.waitForFunction(
      () => document.querySelector('#video_0 video').paused,
    );
  }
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
  const opened = app.waitForEvent('window');
  await app.evaluate(({ BrowserWindow, Menu, dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
    const owner = BrowserWindow.getFocusedWindow();
    Menu.getApplicationMenu()
      .getMenuItemById('open-playlist-file')
      .click(undefined, owner);
  }, playlist);
  const list = await opened;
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
  await revealControls();
  const slider = list.getByRole('slider', { name: '映像の再生位置' });
  await slider.waitFor();
  const track = slider.locator(
    'xpath=ancestor::*[contains(@class,"MuiSlider-root")][1]',
  );
  for (const fraction of [0.7, 0.3, 0.8]) {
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
    await list.waitForFunction((time) => {
      const v = document.querySelector('video');
      return (
        !v.seeking &&
        Math.abs(v.currentTime - time) < 0.4 &&
        v.readyState >= 2 &&
        window.playlistFrames.some((pts) => Math.abs(pts - time) < 0.4)
      );
    }, target);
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
  await list.close();
  await timeline.bringToFront();
  const unavailable =
    '逆再生の画像を確認できませんでした。映像を読み直して再試行してください。';
  assert.equal(
    await main.getByText(unavailable, { exact: true }).isVisible(),
    false,
  );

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
  await app.close();
  app = undefined;
  await exerciseLowRateReverse(dir, pkg, 16);
  await exerciseLowRateReverse(dir, pkg, 4);
  await exerciseLowRateReverse(dir, pkg, 6);
} finally {
  await app?.close();
  await fs.rm(dir, { recursive: true, force: true });
}
