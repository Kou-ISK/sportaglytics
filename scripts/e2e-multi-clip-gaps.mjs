import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// App-owned placements, in package seconds. No proprietary timestamps or
// correction offsets: primary A [0,6), B [6,12); secondary C [1,7), D [8,14).
export async function checkGapMedia(configPath, sources, originals) {
  const { angles } = JSON.parse(await fs.readFile(configPath, 'utf8'));
  assert.deepEqual(angles.map(a => a.id), ['one', 'two']);
  const clips = angles.flatMap(a => a.clips);
  assert.deepEqual(
    clips.map(c => [c.id, c.timelineStartSeconds, c.gapBeforeSeconds]),
    [['A', 0, 0], ['B', 6, 0], ['C', 1, 1], ['D', 8, 1]],
  );
  assert.deepEqual(angles.map(a => a.clips.length), [2, 2]);
  for (const [index, clip] of clips.entries()) {
    assert.ok(Math.abs(clip.durationSeconds - 6) < 0.001);
    const stored = path.join(path.dirname(path.dirname(configPath)), clip.relativePath);
    assert.equal((await fs.readFile(sources[index])).equals(originals[index]),
      true, 'unchanged original ' + clip.id);
    assert.equal(
      (await fs.readFile(stored)).equals(originals[index]),
      true, 'saved source bytes for ' + clip.id,
    );
  }
}

// Observe the uninterrupted first playback, before waiting for D. The video
// element must actually be gone, not paused on the last green frame.
export async function observeRunningGap(page) {
  await page.waitForFunction(() => {
    const main = document.querySelector('#video_0 video');
    return main && !main.paused && !main.seeking && main.readyState >= 2 &&
      /B\.mp4$/.test(main.currentSrc) && main.currentTime > 1.1 &&
      main.currentTime < 1.9 && !document.querySelector('#video_1');
  });
}

export async function exerciseGapSeeks(page, timeline, switchKey = 'Control+Shift+L') {
  await page.waitForFunction(() => {
    const video = document.querySelector('#video_0 video');
    return video?.paused && !video.seeking && /B\.mp4$/.test(video.currentSrc);
  });
  const prior = await page.locator('#video_0 video').evaluate(video => 6 + video.currentTime);
  assert.ok(prior > 8 && prior < 12, 'playback paused on B and D');
  const seek = async (time, secondary, local) => {
    await timeline.evaluate(time => {
      window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time });
    }, time);
    await page.waitForFunction(({ time, secondary, local }) => {
      const settled = (video, source, position) => video && video.paused &&
        video.readyState >= 2 && !video.seeking &&
        video.currentSrc.endsWith(source + '.mp4') &&
        Math.abs(video.currentTime - position) < 0.1;
      const main = document.querySelector('#video_0 video');
      if (!settled(main, time < 6 ? 'A' : 'B', time % 6)) return false;
      return secondary
        ? settled(document.querySelector('#video_1 video'), secondary, local)
        : !document.querySelector('#video_1');
    }, { time, secondary, local });
  };
  await seek(0.5);
  await seek(1.5, 'C', 0.5);
  await seek(6.5, 'C', 5.5);
  await seek(7.5);
  await seek(8.5, 'D', 0.5);
  await page.bringToFront();
  await page.keyboard.press(switchKey);
  await page.waitForFunction(() =>
    document.querySelector('#video_1')?.getBoundingClientRect().width > innerWidth * 0.85);
  // Seek backwards while viewing only the secondary, then restore both panes.
  await seek(7.5);
  await seek(6.5, 'C', 5.5);
  await page.waitForFunction(() =>
    document.querySelector('#video_1')?.getBoundingClientRect().width > innerWidth * 0.85);
  await page.keyboard.press(switchKey);
  await page.waitForFunction(() => ['#video_0', '#video_1'].every(id => {
    const width = document.querySelector(id)?.getBoundingClientRect().width;
    return width > innerWidth * 0.35 && width < innerWidth * 0.6;
  }));
  await seek(prior, 'D', prior - 8);
}

// Decode a single scanline in one pass. Check both panes on either side of
// each boundary. An absent output frame must never count as black.
export function checkGapPixels(ffmpeg, file) {
  const width = 201;
  const pixels = execFileSync(ffmpeg, [
    '-v', 'error', '-i', file, '-vf', 'fps=10,format=rgb24,crop=201:1:0:45',
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1',
  ]);
  const colors = {
    red: [255, 0, 0], blue: [0, 0, 255], green: [0, 128, 0],
    yellow: [255, 255, 0], black: [0, 0, 0],
  };
  for (const [tick, left, right] of [
    [9, 'red', 'black'], [11, 'red', 'green'],
    [59, 'red', 'green'], [61, 'blue', 'green'],
    [69, 'blue', 'green'], [71, 'blue', 'black'],
    [75, 'blue', 'black'], [79, 'blue', 'black'], [81, 'blue', 'yellow'],
  ]) {
    for (const [x, color] of [[40, left], [200, right]]) {
      const offset = 3 * (tick * width + x);
      const rgb = pixels.subarray(offset, offset + 3);
      assert.ok(colors[color].every((value, i) => Math.abs(rgb[i] - value) < 10),
        'export ' + tick / 10 + 's x=' + x + ' expected ' + color + ', got ' + [...rgb]);
    }
  }
}
