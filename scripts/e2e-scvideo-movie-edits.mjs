import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

// Generate self-contained, silent AVC movies. moov follows mdat, so replacing
// the fixture's edit table cannot move any coded sample.
export async function editFixture(root, ffmpeg, encoder) {
  for (const i of [0, 1]) {
    const folder = path.join(root, 'Video', 'Stream000' + i);
    await fs.mkdir(folder, { recursive: true });
    const fileName = i ? 'secondary.mp4' : 'primary.mp4';
    const file = path.join(folder, fileName);
    await fs.writeFile(path.join(folder, 'stream.json'), JSON.stringify({
      id: String(i), name: 'Angle ' + i, segments: [{ fileName, offset: 0 }],
    }));
    const color = (name, duration) => 'color=c=' + name + ':s=160x90:r=25:d=' + duration;
    execFileSync(ffmpeg, [
      '-v', 'error', '-f', 'lavfi', '-i', color(i ? 'green' : 'red', 6),
      '-f', 'lavfi', '-i', color(i ? 'yellow' : 'blue', i ? 6 : 8),
      '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]',
      '-c:v', encoder, '-bf', '0', '-g', '1',
      ...(encoder === 'h264_mf'
        ? ['-hw_encoding', '0', '-profile:v', '66', '-r', '25', '-force_key_frames', '0,6', '-pix_fmt', 'nv12']
        : ['-pix_fmt', 'yuv420p']),
      '-movie_timescale', '1000', '-video_track_timescale', '25000',
      '-use_editlist', '1', file,
    ]);
    if (!i) continue;
    const bytes = await fs.readFile(file);
    const box = name => {
      const pos = bytes.indexOf(name, bytes.indexOf('moov')) - 4;
      assert.ok(pos > bytes.indexOf('mdat'));
      return pos;
    };
    const old = box('elst');
    const table = Buffer.alloc(16 + 4 * 12);
    table.writeUInt32BE(table.length);
    table.write('elst', 4);
    table.writeUInt32BE(4, 12);
    for (const [j, [len, start]] of [[1000, -1], [6000, 0], [1000, -1], [6000, 150000]].entries()) {
      table.writeUInt32BE(len, 16 + j * 12);
      table.writeInt32BE(start, 20 + j * 12);
      table.writeUInt32BE(65536, 24 + j * 12);
    }
    const prior = bytes.readUInt32BE(old);
    for (const type of ['edts', 'trak', 'moov']) {
      const start = box(type);
      bytes.writeUInt32BE(bytes.readUInt32BE(start) + table.length - prior, start);
    }
    for (const [name, offset] of [['mvhd', 24], ['tkhd', 28]]) {
      const pos = box(name);
      assert.equal(bytes[pos + 8], 0);
      assert.equal(bytes.readUInt32BE(pos + offset), 12000);
      bytes.writeUInt32BE(14000, pos + offset);
    }
    await fs.writeFile(file, Buffer.concat([bytes.subarray(0, old), table, bytes.subarray(old + prior)]));
  }
}

// Decode the complete media behind the empty edits. The two staged
// videos must preserve every original frame across the clock discontinuity.
export function checkMovieFrames(ffmpeg, original, parts) {
  const frames = (input, ignoreEdits) => {
    const result = execFileSync(ffmpeg, [
      '-nostdin', '-v', 'error', '-xerror',
      ...(ignoreEdits ? ['-ignore_editlist', '1'] : []),
      '-i', input, '-map', '0:v:0', '-fps_mode', 'passthrough',
      '-f', 'framehash', '-hash', 'sha256', 'pipe:1',
    ], { encoding: 'utf8', windowsHide: true });
    const hashes = result.split(/\r?\n/).filter(line => line && !line.startsWith('#'))
      .map(line => line.split(',').at(-1).trim());
    assert.equal(hashes.length, ignoreEdits ? 300 : 150);
    for (const hash of hashes) assert.match(hash, /^[a-f0-9]{64}$/);
    return hashes;
  };
  const reference = frames(original, true);
  assert.equal(parts.length, 2);
  const restored = parts.flatMap(part => frames(part, false));
  reference.forEach((hash, i) => assert.equal(restored[i], hash, 'source frame ' + i));
}

export async function runningMovieGap(page) {
  await page.waitForFunction(() => {
    const v = document.querySelector('#video_0 video');
    return v && !v.paused && !v.seeking && v.readyState >= 2 && v.currentTime > 7.1 &&
      v.currentTime < 7.9 && !document.querySelector('#video_1');
  });
}

export async function seekMovieEdits(page, timeline) {
  const seek = async (time, part, local) => {
    await timeline.evaluate(t => window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time: t }), time);
    await page.waitForFunction(({ time, part, local }) => {
      const a = document.querySelector('#video_0 video');
      const b = document.querySelector('#video_1 video');
      if (!a?.paused || a.seeking || Math.abs(a.currentTime - time) > 0.1) return false;
      return part ? b?.paused && b.readyState >= 2 && !b.seeking &&
        b.currentSrc.endsWith('part-' + part + '.mp4') && Math.abs(b.currentTime - local) < 0.1
        : !document.querySelector('#video_1');
    }, {time, part, local});
  };
  await seek(0.5);
  await seek(1.5, 1, 0.5);
  await seek(6.5, 1, 5.5);
  await seek(7.5);
  await seek(8.5, 2, 0.5);
  await page.bringToFront();
  await page.keyboard.press('Shift+2');
  await page.waitForFunction(() => document.querySelector('#video_1')?.getBoundingClientRect().width > innerWidth * 0.85);
  await seek(7.5);
  await seek(6.5, 1, 5.5);
  await page.keyboard.press('Shift+2');
  await page.waitForFunction(() => ['#video_0', '#video_1'].every(id =>
    document.querySelector(id)?.getBoundingClientRect().width < innerWidth * 0.6));
  await seek(8.5, 2, 0.5);
}
