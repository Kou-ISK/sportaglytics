import { mediaStep, withinStep, restoreDialogs } from './e2e-media-progress.mjs';
import { execFileSync } from 'node:child_process';
import { ffmpegPath, ffprobePath } from './media-tool-paths.mjs';
import { expect } from 'playwright/test';
import { join } from 'node:path';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { primaryModifier } from './e2e-platform.mjs';

// A file can already contain the new rows while the owning window still
// considers them dirty. Closing then opens a native save prompt. Require
// both observations for the same window inside the original poll budget.
export async function waitForPlaylistCommit(desktop, page, folder, matches) {
  await withinStep(async () => {
    const owner = await desktop.browserWindow(page);
    try {
      await expect.poll(async () => {
        if (!await matches().catch(() => false)) return false;
        return desktop.evaluate(({ app }, { window, folder }) => {
          const require = process.getBuiltinModule('module').createRequire(app.getAppPath() + '/package.json');
          const { getPlaylistWindows } = require('./build/electron/src/playlistWindow/state.js');
          return [...getPlaylistWindows().values()].some((entry) =>
            entry.window === window && entry.filePath === folder && !window.isDestroyed() && !entry.isDirty);
        }, { window: owner, folder });
      }).toBe(true);
    } finally {
      await owner.dispose();
    }
  }, 5000);
}

export async function verifyReportPlaylist(desktop, main, panel, find, root) {
  mediaStep('playlist');
  const button = find.getByRole('button', {
    name: 'チェックした場面をPlaylistに追加',
  });
  const output = join(root, 'selection.stpl');
  const mocks = await desktop.evaluateHandle(({ dialog }, filePath) => {
    const { showSaveDialog, showMessageBox } = dialog;
    let count = 0;
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    dialog.showMessageBox = async (_win, options) => {
      if (!options?.buttons?.includes('参照として追加')) return { response: 1 };
      return { response: count++ === 0 ? 0 : 1 };
    };
    return () => {
      Object.assign(dialog, { showSaveDialog, showMessageBox });
      return count;
    };
  }, output);
  const focus = async (page) => {
    const win = await desktop.browserWindow(page);
    await win.evaluate((w) => w.focus());
    await win.dispose();
    await page.waitForFunction(() => document.hasFocus());
  };
  const close = async (page) => {
    const win = await desktop.browserWindow(page);
    await Promise.all([
      page.waitForEvent('close', { timeout: 30000 }),
      win.evaluate((w) => w.close()),
    ]);
    await win.dispose();
  };
  let failed = false;
  try {
    const count = desktop.windows().length;
    await button.click();
    await expect(find).toContainText('追加をキャンセルしました');
    assert.equal(desktop.windows().length, count);
    const [dest] = await Promise.all([
      desktop.waitForEvent('window', { timeout: 30000 }),
      button.press('Enter'),
    ]);
    await expect(dest.locator('[data-testid^=organizer-clip-]')).toHaveCount(2);
    await focus(dest);
    await dest.keyboard.press(primaryModifier + '+s');
    const save = dest.getByRole('dialog', { name: 'プレイリストを保存' });
    await save.getByRole('textbox').fill('Report selection');
    await save.getByRole('button', { name: /元データにリンク/ }).click();
    await save.getByRole('button', { name: '保存', exact: true }).click();
    const read = async () =>
      JSON.parse(await readFile(join(output, 'playlist.json'), 'utf8')).items;
    await waitForPlaylistCommit(desktop, dest, output, async () => (await read()).length === 2);
    const rows = await read();
    assert.deepEqual(
      rows.map((r) => [r.actionName, r.startTime, r.endTime, r.note]),
      [
        ['Scrum', 4, 6, 'Away'],
        ['Scrum', 4, 6, 'Second'],
      ],
    );
    assert.deepEqual(
      rows.map((r) => r.sourceInstanceNumber),
      [2, 2],
    );
    assert.deepEqual(
      rows.map((r) => JSON.parse(r.timelineItemId)),
      [
        [
          'report',
          0,
          'Away.SCTimeline',
          'st-multi:' + JSON.stringify(['Away.SCTimeline', 'second']),
        ],
        ['report', 0, 'Timeline', 'second'],
      ],
    );
    assert.match(rows[0].videoSource, /Native[.]SCVideo.*local[.]mp4$/);
    assert.equal(rows[0].videoSource2, undefined);
    assert.match(rows[1].videoSource, /Second[.]stpkg.*start1[.]mp4$/);
    assert.match(rows[1].videoSource2, /Second[.]stpkg.*test[.]mp4$/);
    assert.ok(rows[1].mediaReference && rows[1].mediaReference2);
    await close(dest);
    mediaStep('restored');
    const [again] = await Promise.all([
      desktop.waitForEvent('window', { timeout: 30000 }),
      main.evaluate(
        (file) => window.electronAPI.playlist.loadPlaylistFile(file),
        output,
      ),
    ]);
    await expect(again.locator('[data-testid^=organizer-clip-]')).toHaveCount(
      2,
    );
    await expect(again.locator('video[src]').first()).toHaveAttribute(
      'src',
      /Native[.]SCVideo.*local[.]mp4/,
    );
    await focus(again);
    await exportReopenedMovie(desktop, again, root, 'analysis-share', verifyMovie);
    console.log(
      'PASS reopened Playlist MP4: native blue, red/440 Hz, blank/silent gap, green/880 Hz',
    );
    await close(again);
    await focus(panel);
    assert.equal(await withinStep(() => mocks.evaluate((restore) => restore())), 2);
    console.log(
      'PASS report search to Playlist: cancel, confirm by Enter, save, reopen and native source',
    );
  } catch (error) {
    failed = true;
    // Only the synthetic Playlist may still be dirty after a failed assertion.
    await withinStep(() => desktop.evaluate(({ BrowserWindow }) => {
      for (const win of BrowserWindow.getAllWindows())
        if (new URL(win.webContents.getURL()).hash === '#/playlist')
          win.destroy();
    }), 5000).catch(() => mediaStep('shutdown-failed'));
    throw error;
  } finally {
    await restoreDialogs(mocks, failed);
  }
}

export async function exportReopenedMovie(desktop, again, root, name, verify, configure) {
  const directory = join(root, name);
  await mkdir(directory);
  const restore = await desktop.evaluateHandle(({ dialog }, directory) => {
    const before = dialog.showOpenDialog;
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [directory],
    });
    return () => {
      dialog.showOpenDialog = before;
    };
  }, directory);
  let failed = false;
  try {
    await again.keyboard.press(primaryModifier + '+e');
    const dialog = again.getByRole('dialog', {
      name: 'プレイリストのMP4書き出し',
      exact: true,
    });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('radio', { name: /^1ファイル/ })).toBeChecked();
    const mode = dialog.getByRole('button', {
      name: '各クリップの既定アングル',
      exact: true,
    });
    await expect(mode).toHaveAttribute('aria-pressed', 'true');
    if (configure) await configure(dialog);
    await dialog.getByLabel('ファイル名 (拡張子不要)').fill(name);
    await dialog
      .getByRole('radio', { name: '含めない', exact: true })
      .check();
    mediaStep('export-open');
    const [progress] = await Promise.all([
      desktop.waitForEvent('window', { timeout: 30000 }),
      dialog.getByRole('button', { name: '書き出す', exact: true }).click(),
    ]);
    mediaStep('export-start');
    try {
      await progress
        .getByText('書き出し完了', { exact: true })
        .waitFor({ timeout: 90000 });
    } catch (error) {
      // The gate already failed. Only distinguish the last visible product
      // state by line number. Never disclose names, paths or encoder logs.
      mediaStep('export-failed');
      const visible = (label) => withinStep(
        () => progress.getByText(label, { exact: true }).isVisible(), 1000,
      ).catch(() => false);
      if (progress.isClosed()) throw Error('Export window closed');
      if (await visible('書き出し失敗')) throw Error('Export rejected');
      if (await visible('クリップを結合中...')) throw Error('Join pending');
      if (await visible('映像を書き出し中')) throw Error('Export pending');
      throw error;
    }
    mediaStep('export-ready');
    const files = (await readdir(directory)).filter((s) =>
      s.endsWith('.mp4'),
    );
    assert.equal(files.length, 1);
    const path = join(directory, files[0]);
    verify(path);
    mediaStep('export-verified');
    if (!progress.isClosed()) {
      const win = await desktop.browserWindow(progress);
      await Promise.all([
        progress.waitForEvent('close', { timeout: 30000 }),
        withinStep(() => win.evaluate((w) => w.close())),
      ]);
      await win.dispose();
    }
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    await restoreDialogs(restore, failed);
  }
}

// Decode the actual file published by the export window. The two events have
// identical in/out points but different frame clocks and audio track counts.
function verifyMovie(path) {
  const options = { timeout: 15000, killSignal: 'SIGKILL' };
  const { format, streams } = JSON.parse(
    execFileSync(
      ffprobePath,
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration:stream=codec_type,start_time,duration',
        '-of',
        'json',
        path,
      ],
      options,
    ),
  );
  assert.ok(
    Math.abs(Number(format.duration) - 4) < 0.05,
    'combined duration ' + format.duration,
  );
  assert.deepEqual(streams.map((s) => s.codec_type).sort(), ['audio', 'video']);
  for (const stream of streams) {
    assert.ok(
      Math.abs(Number(stream.start_time)) < 0.001,
      stream.codec_type + ' start',
    );
    assert.ok(
      Math.abs(Number(stream.duration) - 4) < 0.05,
      stream.codec_type + ' duration',
    );
  }
  const decode = (...args) =>
    execFileSync(
      ffmpegPath,
      ['-v', 'error', '-i', path, ...args, 'pipe:1'],
      options,
    );
  const video = decode(
    '-vf',
    'fps=10,scale=1:1',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
  );
  const pcm = decode('-map', '0:a:0', '-ac', '1', '-ar', '8000', '-f', 's16le');
  for (const [frame, channel, hz] of [
    [1, 2, 0],
    [18, 2, 0],
    [22, 0, 440],
    [29, -1, 0],
    [35, 1, 880],
    [38, 1, 880],
  ]) {
    const pixel = video.subarray(3 * frame, 3 * frame + 3);
    assert.equal(pixel.length, 3);
    pixel.forEach((v, j) =>
      assert.ok(channel === j ? v > 150 : v < 50, 'frame ' + frame),
    );
    const start = 1600 * frame;
    let peak = 0;
    let rises = 0;
    let last = 0;
    for (let i = start; i < start + 1600; i += 2) {
      const value = pcm.readInt16LE(i);
      peak = Math.max(peak, Math.abs(value));
      if (last <= 0 && value > 0) rises++;
      last = value;
    }
    assert.ok(
      hz ? peak > 500 && Math.abs(rises * 10 - hz) < 30 : peak < 50,
      'sound at frame ' + frame,
    );
  }
}
