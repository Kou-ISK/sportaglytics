import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { getTimelineWindow } from './e2e-angle-sync-workspace.mjs';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { fixtureH264Encoder, primaryModifier } from './e2e-platform.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';

export async function exerciseLowRateReverse(dir, pkg, fps) {
  const low = path.join(dir, `Low-rate-${fps}.stpkg`);
  await fs.mkdir(path.join(low, 'videos'), { recursive: true });
  await fs.cp(path.join(pkg, '.metadata'), path.join(low, '.metadata'), {
    recursive: true,
  });
  await fs.copyFile(
    path.join(pkg, 'timeline.json'),
    path.join(low, 'timeline.json'),
  );
  execFileSync(ffmpegPath, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    `testsrc2=size=640x360:rate=${fps}:duration=36`,
    '-c:v',
    fixtureH264Encoder,
    '-g',
    fps === 6 ? '180' : '48',
    '-pix_fmt',
    'yuv420p',
    path.join(low, 'videos', 'angle.mp4'),
  ]);
  const app = await electron.launch(
    getElectronLaunchOptions(path.join(dir, `low-rate-profile-${fps}`), [low]),
  );
  try {
    const main = await app.firstWindow();
    const timeline = await getTimelineWindow(app);
    await timeline.getByTestId('timeline-instance-scene').waitFor();
    const video = main.locator('#video_0 video');
    await video.evaluate((v) => {
      window.lowRateFrames = [];
      window.addEventListener('video-seek-start', ({ detail }) => {
        if (
          detail?.reverse &&
          window.directionPress &&
          !window.firstDirectionSeek
        ) {
          window.firstDirectionSeek = {
            requested: detail.time,
            visible: window.lowRateFrames.at(-1),
          };
        }
      });
      const observe = (now, frame) => {
        window.lastImageAt = now;
        window.lowRateFrames.push(frame.mediaTime);
        v.requestVideoFrameCallback(observe);
      };
      v.requestVideoFrameCallback(observe);
    });
    const box = await timeline
      .getByTestId('timeline-time-origin')
      .boundingBox();
    assert(box);
    await timeline.mouse.click(box.x + box.width * 0.78, box.y + 6);
    await main.waitForFunction(
      () => Math.abs(window.lowRateFrames.at(-1) - 28.08) < 0.3,
    );
    await timeline.evaluate(() => document.activeElement?.blur());
    const rulerImage = await video.evaluate(() => {
      const pts = window.lowRateFrames.at(-1);
      window.lowRateFrames.length = 0;
      return pts;
    });
    await timeline.keyboard.down(primaryModifier);
    try {
      await timeline.keyboard.down('ArrowLeft');
      await main.waitForFunction(
        () => {
          const frames = window.lowRateFrames;
          return (
            frames.filter((pts, i) => i && pts < frames[i - 1]).length >= 8 &&
            frames[0] > 27 &&
            frames[0] - frames.at(-1) >= 6
          );
        },
        undefined,
        { timeout: 4500 },
      );
      const firstEarlier = await main.evaluate(
        (pts) => window.lowRateFrames.find((frame) => frame < pts - 0.04),
        rulerImage,
      );
      assert(
        firstEarlier >= rulerImage - 0.65,
        `${fps} fps ruler image ${rulerImage}, first earlier image ${firstEarlier}`,
      );
    } finally {
      await timeline.keyboard.up('ArrowLeft');
      await timeline.keyboard.up(primaryModifier);
    }
    await main.waitForFunction(
      () => document.querySelector('#video_0 video').paused,
    );
    // Exercise both a settled 1x stream and the instant of key release.
    await timeline.keyboard.press('Space');
    await main.waitForFunction(
      () => !document.querySelector('#video_0 video').paused,
    );
    const beforeForward = await video.evaluate(
      () => window.lowRateFrames.length,
    );
    await timeline.keyboard.down('Alt');
    try {
      await timeline.keyboard.down('ArrowRight');
      await main.waitForFunction(
        (n) =>
          document.querySelector('#video_0 video').playbackRate === 6 &&
          window.lowRateFrames.length >= n + 5,
        beforeForward,
      );
    } finally {
      await timeline.keyboard.up('ArrowRight');
      await timeline.keyboard.up('Alt');
    }
    await main.waitForFunction(() => {
      const v = document.querySelector('#video_0 video');
      return !v.paused && v.playbackRate === 1;
    });
    if (fps !== 6) {
      const returned = await video.evaluate(() => window.lowRateFrames.length);
      await main.waitForFunction(
        (n) => window.lowRateFrames.length >= n + 3,
        returned,
      );
    }
    if (fps === 4) {
      // At four frames per second a visible frame can legitimately remain
      // on screen for more than the normal 100 ms transport tick.
      await main.waitForFunction(() => {
        const age = performance.now() - window.lastImageAt;
        return (
          age > 130 &&
          document.querySelector('#video_0 video').currentTime -
            window.lowRateFrames.at(-1) >
            0.12
        );
      });
    }
    await video.evaluate(() => {
      window.directionPress = true;
    });
    await timeline.keyboard.down(primaryModifier);
    try {
      await timeline.keyboard.down('ArrowLeft');
      await main.waitForFunction(
        () => {
          const first = window.firstDirectionSeek;
          return first && window.lowRateFrames.at(-1) < first.visible - 1;
        },
        undefined,
        { timeout: 4500 },
      );
      const first = await video.evaluate(() => window.firstDirectionSeek);
      assert(
        first.requested < first.visible,
        `${fps} fps reverse must start behind the displayed normal-speed frame: ${JSON.stringify(first)}`,
      );
    } finally {
      await timeline.keyboard.up('ArrowLeft');
      await timeline.keyboard.up(primaryModifier);
    }
    console.log(
      fps === 6
        ? 'Timeline: 6 fps immediate fast-forward release and reverse from the displayed frame passed'
        : `Timeline: ${fps} fps forward, three normal-speed images and 6x reverse from the displayed frame passed`,
    );
    console.log(
      `Timeline: ${fps} fps decoded images continued for at least six seconds of source during held reverse`,
    );
  } finally {
    await app.close();
  }
}
