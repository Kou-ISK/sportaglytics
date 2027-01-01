import assert from 'node:assert/strict';
import {
  mkdir,
  readFile,
  readdir,
  realpath,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'playwright/test';
import { fixtureH264Encoder, primaryModifier } from './e2e-platform.mjs';
import { exportReopenedMovie } from './e2e-report-playlist.mjs';
import {
  verifyClockMovie,
  verifySequenceMovie,
} from './report-clock-movie.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';
import { generateVideoInput } from './macos/release-video-input.mjs';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const read = async (out) =>
  JSON.parse(await readFile(join(out, 'playlist.json'), 'utf8')).items;
export async function transferConfirmedClock(app, page, root) {
  const pkg = join(root, 'Two.SCVideo');
  // The first camera is continuous green. Select the second camera so
  // accidentally reverting to the default cannot pass the pixel check.
  const stream = join(pkg, 'Video', 'Stream0001');
  const out = join(root, 'Clock.stpl');
  const sequence = join(root, 'Sequence.stpl');
  await mkdir(stream, { recursive: true });
  const files = ['red', 'blue'];
  const wide = join(pkg, 'Video', 'Stream0000');
  await mkdir(wide, { recursive: true });
  await writeFile(
    join(wide, 'stream.json'),
    JSON.stringify({
      id: 'wide',
      name: 'Wide',
      segments: [{ fileName: 'green.mp4', offset: 0 }],
    }),
  );
  for (const [i, color] of [...files, 'green'].entries()) {
    const continuous = color === 'green';
    generateVideoInput(
      ffmpegPath,
      [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=' + color + ':s=160x90:r=25:d=' + (continuous ? 4 : 2),
        '-c:v',
        fixtureH264Encoder,
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        'use_metadata_tags',
        '-metadata',
        'com.apple.quicktime.creationdate=2026-01-01T00:00:0' +
          (continuous ? 0 : i * 2) +
          '+0000',
        join(continuous ? wide : stream, color + '.mp4'),
      ],
      { timeout: 30000, killSignal: 'SIGKILL' },
    );
  }
  await writeFile(
    join(pkg, 'Video/video.json'),
    JSON.stringify({ id: 'match' }),
  );
  await writeFile(
    join(stream, 'stream.json'),
    JSON.stringify({
      id: 'side',
      name: 'Side',
      segments: files.map((c, i) => ({ fileName: c + '.mp4', offset: 20 + i })),
    }),
  );
  await writeFile(
    join(pkg, 'Game.SCTimeline'),
    JSON.stringify({
      timeline: {
        uniqueId: 'match',
        rows: [
          {
            uniqueId: 'play',
            name: 'Play',
            rowNum: 0,
            color: '#225588',
            instances: [
              {
                uniqueId: 'cross',
                notes: '',
                labels: [],
                startTime: 1.5,
                endTime: 2.5,
              },
              {
                uniqueId: 'inside',
                notes: '',
                labels: [],
                startTime: 2.25,
                endTime: 3.25,
              },
            ],
          },
        ],
      },
    }),
  );
  const snapshot = async () =>
    Promise.all(
      (await readdir(pkg, { recursive: true }))
        .sort()
        .filter((file) => /\.(mp4|json|SCTimeline)$/.test(file))
        .map(async (name) => [name, await readFile(join(pkg, name))]),
    );
  const before = await snapshot();
  const restore = await app.evaluateHandle(
    ({ dialog }, { pkg, out, sequence }) => {
      const { showOpenDialog, showSaveDialog, showMessageBox } = dialog;
      let clock = 0,
        transfer = 0,
        expanded = 0;
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [pkg],
      });
      dialog.showSaveDialog = async () => ({
        canceled: false,
        filePath: expanded ? sequence : out,
      });
      dialog.showMessageBox = async (_owner, opts) => {
        if (
          opts.buttons?.includes('参照として追加') &&
          opts.detail?.includes('全アングルを順番に追加') &&
          opts.message.includes('3 件')
        ) {
          expanded++;
          return { response: 1 };
        }
        if (opts.buttons?.includes('日時で配置して参照')) {
          clock++;
          return { response: 1 };
        }
        if (
          opts.buttons?.includes('参照として追加') &&
          opts.detail?.includes('選択した1映像') &&
          opts.detail?.includes('各ファイルの先頭を0秒')
        ) {
          transfer++;
          return { response: 1 };
        }
        if (opts.buttons?.[1] === '保存しない' && transfer === 1)
          return { response: 1 };
        return { response: 0 };
      };
      return () => {
        Object.assign(dialog, {
          showOpenDialog,
          showSaveDialog,
          showMessageBox,
        });
        return [clock, transfer, expanded];
      };
    },
    { pkg, out, sequence },
  );
  let counts;
  try {
    await page.bringToFront();
    await button(page, '参照を終了').click();
    await button(page, '別の試合を選択（複数可）').click();
    await button(page, '選択した試合を検索').click();
    const find = page.getByRole('group', { name: '試合横断検索' });
    const boxes = find.getByRole('checkbox', { name: /Play ·/ });
    await expect(boxes).toHaveCount(2);
    await boxes.first().check();
    await boxes.last().check();
    const send = button(find, 'チェックした場面をPlaylistに追加');
    await send.click();
    await expect(find.getByRole('alert')).toContainText('一括追加できません');
    await boxes.first().uncheck();
    // Second side clip and continuous wide clip have different file clocks.
    await expect(find.getByRole('alert')).toHaveCount(0);
    await send.click();
    await expect(find.getByRole('alert')).toContainText('一括追加できません');
    await find.getByLabel(/の保存映像/).selectOption('1');
    await expect(find.getByRole('alert')).toHaveCount(0);
    const [playlist] = await Promise.all([
      app.waitForEvent('window'),
      send.press('Enter'),
    ]);
    await expect(playlist.getByTestId(/^organizer-clip-/)).toHaveCount(1);
    await playlist.bringToFront();
    await playlist.keyboard.press(primaryModifier + '+s');
    const save = playlist.getByRole('dialog', { name: 'プレイリストを保存' });
    await save.getByRole('textbox').fill('Clock');
    await save.getByRole('button', { name: /元データにリンク/ }).click();
    await button(save, '保存').click();
    await expect
      .poll(() =>
        read(out).then(
          (items) => items.length,
          () => 0,
        ),
      )
      .toBe(1);
    const [item] = await read(out);
    assert.ok(!item.videoSource2);
    assert.equal(item.videoSource, await realpath(join(stream, 'blue.mp4')));
    assert.deepEqual(
      [item.startTime, item.endTime, item.sourceInstanceNumber],
      [0.25, 1.25, 2],
    );
    assert.deepEqual(JSON.parse(item.timelineItemId), [
      'report',
      0,
      'Game.SCTimeline',
      { origin: 2, start: 2.25, end: 3.25 },
      'inside',
    ]);
    await expect(save).toBeHidden();
    const saved = await app.browserWindow(playlist);
    await Promise.all([
      playlist.waitForEvent('close'),
      saved.evaluate((w) => w.close()),
    ]);
    await saved.dispose();
    await page.bringToFront();
    await boxes.last().uncheck();
    await boxes.first().check();
    await find.getByLabel('全映像をアングル別に順番に追加').check();
    const [parts] = await Promise.all([
      app.waitForEvent('window'),
      send.click(),
    ]);
    await expect(parts.getByTestId(/^organizer-clip-/)).toHaveCount(3);
    await parts.bringToFront();
    await parts.keyboard.press(primaryModifier + '+s');
    const next = parts.getByRole('dialog', { name: 'プレイリストを保存' });
    await next.getByRole('textbox').fill('Sequence');
    await next.getByRole('button', { name: /元データにリンク/ }).click();
    await button(next, '保存').click();
    await expect
      .poll(() =>
        read(sequence).then(
          (items) => items.length,
          () => 0,
        ),
      )
      .toBe(3);
    const all = await read(sequence);
    assert.deepEqual(
      all.map((i) => [
        i.videoSource,
        i.startTime,
        i.endTime,
        i.sourceInstanceNumber,
        JSON.parse(i.timelineItemId).at(-1),
      ]),
      [
        [await realpath(join(wide, 'green.mp4')), 1.5, 2.5, 1, 'cross'],
        [await realpath(join(stream, 'red.mp4')), 1.5, 2, 1, 'cross'],
        [await realpath(join(stream, 'blue.mp4')), 0, 0.5, 1, 'cross'],
      ],
    );
    assert.equal(new Set(all.map((i) => i.id)).size, 3);
    assert.equal(new Set(all.map((i) => i.timelineItemId)).size, 3);
    assert.deepEqual(await read(out), [item]);
  } finally {
    counts = await restore.evaluate((fn) => fn());
    await restore.dispose();
  }
  assert.deepEqual(counts, [1, 1, 1]);
  return async (desktop, main) => {
    const [again] = await Promise.all([
      desktop.waitForEvent('window'),
      main.evaluate(
        (file) => window.electronAPI.playlist.loadPlaylistFile(file),
        out,
      ),
    ]);
    await expect(again.getByTestId(/^organizer-clip-/)).toHaveCount(1);
    await again.getByTestId(/^organizer-clip-/).dblclick();
    await expect(again.locator('video[src]').first()).toHaveAttribute(
      'src',
      /Two[.]SCVideo.*blue[.]mp4/,
    );
    await again.waitForFunction(
      () => {
        const video = document.querySelector('video[src]');
        return (
          video &&
          video.currentSrc.includes('blue.mp4') &&
          !video.paused &&
          !video.seeking &&
          video.currentTime > 0.27 &&
          video.currentTime < 1.25
        );
      },
      undefined,
      { timeout: 5000 },
    );
    await again.bringToFront();
    await again.waitForFunction(() => document.hasFocus());
    await exportReopenedMovie(
      desktop,
      again,
      root,
      'side-camera',
      verifyClockMovie,
    );
    const opened = await desktop.browserWindow(again);
    await Promise.all([
      again.waitForEvent('close'),
      opened.evaluate((w) => w.close()),
    ]);
    await opened.dispose();
    const [parts] = await Promise.all([
      desktop.waitForEvent('window'),
      main.evaluate(
        (file) => window.electronAPI.playlist.loadPlaylistFile(file),
        sequence,
      ),
    ]);
    await expect(parts.getByTestId(/^organizer-clip-/)).toHaveCount(3);
    await parts.bringToFront();
    await parts.waitForFunction(() => document.hasFocus());
    await exportReopenedMovie(
      desktop,
      parts,
      root,
      'all-angles',
      verifySequenceMovie,
    );
    assert.deepEqual(await snapshot(), before);
    console.log(
      'PASS native clock: reject partial transfer, retain original time, reopen and export second camera as one blue clip',
    );
  };
}
