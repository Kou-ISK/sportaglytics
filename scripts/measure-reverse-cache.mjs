import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { getTimelineWindow } from './e2e-angle-sync-workspace.mjs';
import { primaryModifier } from './e2e-platform.mjs';

const dir = await fs.mkdtemp(
  path.join(process.env.RUNNER_TEMP, 'sportaglytics-reverse-'),
);
const pkg = path.join(dir, 'Synthetic.stpkg');
const movie = path.join(pkg, 'videos', 'angle.mp4');
const duration = 150 * 60;
let app;
try {
  await fs.mkdir(path.dirname(movie), { recursive: true });
  await fs.mkdir(path.join(pkg, '.metadata'));
  const source = path.join(
    process.env.RUNNER_TEMP,
    'synthetic-reverse-cache',
    '150min.mp4',
  );
  await fs.link(source, movie);
  const cache = (mode) =>
    console.log(
      execFileSync(
        'python3',
        [
          path.join(
            import.meta.dirname,
            'diagnostics/reverse-fixture-cache.py',
          ),
          mode,
        ],
        { encoding: 'utf8' },
      ).trim(),
    );
  const condition = process.argv[2];
  assert(['cold', 'warm'].includes(condition));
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
          startTime: 3750,
          endTime: 3830,
          labels: [],
        },
      ],
    }),
  );
  cache(condition);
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
    window.fastFrames = [];
    window.displayTimes = [];
    const observe = (_, metadata) => {
      window.displayTimes.push([
        performance.timeOrigin + performance.now(),
        metadata.mediaTime,
      ]);
      window.lastPresented = metadata.mediaTime;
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
    await main.waitForFunction(
      ({ target, step }) => {
        const v = document.querySelector('#video_0 video');
        return (
          v.readyState >= 2 &&
          !v.seeking &&
          Math.abs(v.currentTime - target) <= step &&
          Math.abs(window.lastPresented - v.currentTime) < 0.3
        );
      },
      { target: duration * position, step: (duration / bounds.width) * 1.5 },
    );
    console.log('REVIEW_POSITION', await video.evaluate((v) => v.currentTime));
  };
  await timeline.evaluate(() =>
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'ArrowLeft' && !event.repeat)
          window.reversePressed = performance.timeOrigin + performance.now();
      },
      true,
    ),
  );
  for (let trial = 0; trial < 2; trial++) {
    cache('observe');
    const position = 0.7;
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
    await timeline.keyboard.down(primaryModifier);
    try {
      await timeline.keyboard.down('ArrowLeft');
      await new Promise((resolve) => setTimeout(resolve, 3000));
      const pressed = await timeline.evaluate(() => window.reversePressed);
      const observations = await main.evaluate(() => window.displayTimes);
      const previous = observations.filter(([t]) => t <= pressed).at(-1);
      assert(previous);
      let earliest = previous[1];
      const reverseTimes = [];
      for (const [at, pts] of observations)
        if (at >= pressed && pts < earliest - 1e-6) {
          reverseTimes.push([at, pts]);
          earliest = pts;
        }
      assert(
        reverseTimes.length >= 3,
        'three displayed reverse frames during the hold',
      );
      const gaps = reverseTimes
        .slice(1)
        .map(([at], i) => at - reverseTimes[i][0]);
      console.log(
        'REVERSE_METRICS',
        JSON.stringify({
          condition,
          trial: trial + 1,
          frames: reverseTimes.length,
          firstMs: Math.round(reverseTimes[0][0] - pressed),
          maxGapMs: Math.round(Math.max(...gaps)),
          reversedSeconds: Number((previous[1] - earliest).toFixed(3)),
        }),
      );
    } finally {
      await timeline.keyboard.up('ArrowLeft');
      await timeline.keyboard.up(primaryModifier);
    }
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
  console.log('TRANSPORT_PASS', condition);
} finally {
  await app?.close();
  await fs.rm(dir, { recursive: true, force: true });
}
