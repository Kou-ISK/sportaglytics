import { generateVideoInput } from './macos/release-video-input.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { fixtureH264Encoder } from './e2e-platform.mjs';
import { ffmpegPath, ffprobePath } from './media-tool-paths.mjs';

async function checkNativePreflight(host, dir, source, start, duration, reason) {
  const fifo = path.join(dir, 'control.fifo');
  execFileSync('mkfifo', ['-m', '600', fifo]);
  const control = await fs.open(fifo, constants.O_RDWR);
  const manifest = path.join(dir, 'request.json');
  const output = path.join(dir, 'native-candidate.mp4');
  try {
    const run = async (clipStart, clipDuration, version = 1) => {
      await fs.writeFile(manifest, JSON.stringify({
        version, source, output, audioTrack: 0, start: clipStart, duration: clipDuration, maxOutputBytes: 8 * 1024 * 1024,
        ...(version === 2 ? { deadlineSeconds: 30 } : {}),
      }));
      return JSON.parse(execFileSync(host, ['--export-clip', manifest], {
        stdio: [control.fd, 'pipe', 'pipe'], timeout: 30000,
      }));
    };
    for (const version of reason === 'aac-edit-clock' ? [1, 2] : [1]) {
      assert.deepEqual(await run(start, duration, version), { version, status: 'unsupported', reason });
      await assert.rejects(fs.stat(output), { code: 'ENOENT' });
    }
    const receipt = await run(reason === 'aac-edit-clock' ? 0 : start, 2);
    assert.equal(receipt.status, 'completed');
    assert.ok(Math.abs(receipt.duration - 2) <= 1 / 120000);
    assert.ok((await fs.stat(output)).size > 0);
    await fs.unlink(output);
  } finally {
    await control.close();
  }
}

export async function exerciseFractionalClipExport(clickVideoExport) {
  await exerciseSelection(clickVideoExport, 48000, 0.25001, 2.10003, 'fractional-duration');
  await exerciseSelection(clickVideoExport, 44100, 0.25, 2, 'aac-edit-clock');
}

async function exerciseSelection(clickVideoExport, rate, start, duration, reason) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fractional-selection-'));
  const pkg = path.join(dir, 'Fractional.stpkg');
  const source = 'videos/source.mp4';
  let app;
  try {
    await fs.mkdir(path.join(pkg, 'videos'), { recursive: true });
    await fs.mkdir(path.join(pkg, '.metadata'));
    generateVideoInput(ffmpegPath, [
      '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30',
      '-f', 'lavfi', '-i', `sine=frequency=660:sample_rate=${rate}`, '-t', '5',
      '-c:v', fixtureH264Encoder, '-pix_fmt', 'yuv420p', '-video_track_timescale', '15360',
      '-c:a', 'aac', path.join(pkg, source),
    ]);
    await fs.writeFile(path.join(pkg, '.metadata/config.json'), JSON.stringify({
      packageFormatVersion: 1, primaryAngleId: 'a', angles: [{
        id: 'a', name: 'Angle', sourceKind: 'local', relativePath: source,
        clips: [{ id: 'source', sourceKind: 'local', relativePath: source, gapBeforeSeconds: 0, timelineStartSeconds: 0, durationSeconds: 5 }],
      }],
    }));
    await fs.writeFile(path.join(pkg, 'timeline.json'), JSON.stringify({
      version: 2, rows: [{ id: 'r', name: 'Review', color: '#334455' }],
      instances: [{ id: 'fractional', actionName: 'Review', startTime: start, endTime: start + duration }],
    }));
    app = await electron.launch(getElectronLaunchOptions(path.join(dir, 'profile')));
    if (process.platform === 'darwin' && process.arch === 'arm64' &&
        (process.env.E2E_APP_PATH || process.argv.includes('--verify-native-preflight'))) {
      const host = process.env.E2E_APP_PATH
        ? path.join(await app.evaluate(() => process.resourcesPath), 'native-playback', 'NativeProductHost')
        : path.resolve('.cache/native-playback/darwin-arm64/NativeProductHost');
      await checkNativePreflight(host, dir, path.join(pkg, source), start, duration, reason);
    }
    const main = await app.firstWindow();
    await main.evaluate(() => localStorage.setItem('sportaglytics-onboarding-completed', 'true'));
    await main.reload();
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, pkg);
    const opened = app.waitForEvent('window');
    await main.getByRole('button', { name: 'パッケージを開く', exact: true }).click();
    const timeline = await opened;
    await timeline.getByTestId('timeline-instance-fractional').click();
    await clickVideoExport(app, timeline);
    const dialog = timeline.getByRole('dialog').filter({ hasText: 'クリップ書き出し' });
    await dialog.getByRole('radio', { name: /選択インスタンス.*1 件/ }).check();
    await dialog.getByRole('radio', { name: '含めない', exact: true }).check();
    await dialog.getByLabel('ファイル名（連結時）/ プレフィックス').fill('fractional');
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
    }, dir);
    const progress = app.waitForEvent('window');
    await dialog.getByRole('button', { name: '書き出し', exact: true }).click();
    await (await progress).getByText('書き出し完了', { exact: true }).waitFor({ timeout: 60000 });
    const outputs = (await fs.readdir(dir)).filter((name) => name.endsWith('.mp4'));
    assert.equal(outputs.length, 1);
    const file = path.join(dir, outputs[0]);
    const { streams, format } = JSON.parse(execFileSync(ffprobePath, [
      '-v', 'error', '-show_format', '-show_streams', '-of', 'json', file,
    ]));
    assert.deepEqual(streams.map((s) => s.codec_type).sort(), ['audio', 'video']);
    const video = streams.find((s) => s.codec_type === 'video');
    const audio = streams.find((s) => s.codec_type === 'audio');
    assert.equal(video.codec_name, 'h264');
    assert.equal(audio.codec_name, 'aac');
    assert.ok(Math.abs(Number(format.duration) - duration) <= 1 / 30, 'encoded selection duration');
    assert.ok(Math.abs(Number(audio.duration) - duration) <= 1024 / Number(audio.sample_rate), 'encoded audio interval');
    if (reason === 'aac-edit-clock') {
      assert.ok(Math.abs(Number(audio.start_time)) <= 1 / Number(audio.sample_rate));
      assert.ok(Math.abs(Number(audio.duration) - duration) <= 2 / Number(audio.sample_rate), 'two-second audio cut is sample-accurate');
    }
    execFileSync(ffmpegPath, ['-v', 'error', '-xerror', '-i', file, '-map', '0:v:0', '-map', '0:a:0', '-f', 'null', '-']);
    console.log(reason === 'fractional-duration'
      ? 'Fractional Timeline selection -> no overlay -> decoded H.264/AAC MP4 passed'
      : '44.1 kHz AAC edit: selected interval -> no overlay -> decoded video and audio passed');
  } finally {
    try { await app?.close(); } finally { await fs.rm(dir, { recursive: true, force: true }); }
  }
}
