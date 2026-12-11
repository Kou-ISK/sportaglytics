import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { getTimelineWindow } from './e2e-angle-sync-workspace.mjs';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { fixtureH264Encoder, primaryModifier } from './e2e-platform.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';

export async function exerciseLowRateReverse(dir, pkg) {
  const low = path.join(dir, 'Low-rate.stpkg');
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
    'testsrc2=size=640x360:rate=16:duration=36',
    '-c:v',
    fixtureH264Encoder,
    '-g',
    '48',
    '-pix_fmt',
    'yuv420p',
    path.join(low, 'videos', 'angle.mp4'),
  ]);
  const app = await electron.launch(
    getElectronLaunchOptions(path.join(dir, 'low-rate-profile'), [low]),
  );
  try {
    const main = await app.firstWindow();
    const timeline = await getTimelineWindow(app);
    await timeline.getByTestId('timeline-instance-scene').waitFor();
    const video = main.locator('#video_0 video');
    await video.evaluate((v) => {
      window.lowRateFrames = [];
      const observe = (_now, frame) => {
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
    await video.evaluate(() => {
      window.lowRateFrames.length = 0;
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
    } finally {
      await timeline.keyboard.up('ArrowLeft');
      await timeline.keyboard.up(primaryModifier);
    }
    await main.waitForFunction(
      () => document.querySelector('#video_0 video').paused,
    );
    console.log(
      'Timeline: 16 fps decoded images continued for at least six seconds of source during held reverse',
    );
  } finally {
    await app.close();
  }
}
