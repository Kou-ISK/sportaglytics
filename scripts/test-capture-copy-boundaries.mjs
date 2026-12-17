// Run against the compiled recorder command and the same tools as the app.
// The two remuxes consume exactly the same synthetic Matroska bytes.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fixtureH264Encoder } from './e2e-platform.mjs';
import { ffmpegPath, ffprobePath } from './media-tool-paths.mjs';

const { buildCaptureCommand, parseCompletedSegments } = createRequire(
  import.meta.url,
)('../build/electron/src/liveCapture/captureCommand.js');
const command = buildCaptureCommand(
  { id: 'synthetic', name: 'Synthetic', kind: 'device', videoCodec: 'h264' },
  '720p',
);
const control = command.slice();
const filter = control.indexOf('-bsf:v');
assert.ok(filter > 0 && control[filter + 1].startsWith('setts='));
control.splice(filter, 2);

const root = mkdtempSync(path.join(tmpdir(), 'capture-sparse-'));
try {
  // Keep one of five 30 fps frames. Deliberately drop the frames between
  // 5.5 and 6 s, longer than the maximum permitted sample extension.
  const source = path.join(root, 'sparse.mkv');
  execFileSync(ffmpegPath, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=640x360:rate=30:duration=8',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:sample_rate=48000:duration=8',
    '-vf',
    "select='eq(mod(n,5),0)*not(between(n,166,179))'",
    '-fps_mode',
    'vfr',
    '-c:v',
    fixtureH264Encoder,
    '-bf',
    '0',
    '-g',
    '60',
    '-force_key_frames',
    'expr:gte(t,n_forced*2)',
    '-c:a',
    'pcm_s16le',
    source,
  ]);
  const input = readFileSync(source);
  function remux(name, args) {
    const cwd = path.join(root, name);
    mkdirSync(cwd);
    execFileSync(ffmpegPath, args, { cwd, input, timeout: 30000 });
    const list = parseCompletedSegments(
      readFileSync(path.join(cwd, 'segments.csv'), 'utf8'),
    );
    assert.equal(list.length, 4);
    return list.map(({ file, start }) => {
      const { packets, streams } = JSON.parse(
        execFileSync(
          ffprobePath,
          [
            '-v',
            'error',
            '-show_data_hash',
            'sha256',
            '-show_entries',
            'packet=stream_index,pts,dts,data_hash:stream=codec_type,start_time,duration,time_base',
            '-of',
            'json',
            file,
          ],
          { cwd, encoding: 'utf8' },
        ),
      );
      assert.ok(
        packets.length &&
          packets.every(
            (p) =>
              /^SHA256:[a-f0-9]{64}$/i.test(p.data_hash) &&
              Number.isFinite(p.pts) &&
              Number.isFinite(p.dts),
          ),
      );
      const video = streams.find((s) => s.codec_type === 'video');
      const audio = streams.find((s) => s.codec_type === 'audio');
      assert.ok(video && audio);
      return {
        start,
        packets,
        audio,
        timeBase: video.time_base,
        end: start + Number(video.start_time) + Number(video.duration),
      };
    });
  }
  const old = remux('control', control);
  const fixed = remux('device-copy', command);
  const gaps = [];
  for (const [i, clip] of fixed.entries()) {
    const previous = old[i];
    assert.equal(clip.start, previous.start);
    assert.equal(clip.timeBase, previous.timeBase);
    assert.deepEqual(clip.packets, previous.packets);
    assert.deepEqual(clip.audio, previous.audio);
    if (i >= 2) {
      assert.equal(
        clip.end,
        previous.end,
        'large gap and terminal sample must stay unchanged',
      );
      if (i === 2) assert.ok(fixed[i + 1].start - clip.end > 0.25);
      continue;
    }
    const before = fixed[i + 1].start - previous.end;
    const after = fixed[i + 1].start - clip.end;
    assert.ok(before > 0.1, 'control must reproduce a short last sample');
    assert.ok(
      Math.abs(after) < 0.001,
      'video ends at the next sample without moving it',
    );
    gaps.push([Math.round(before * 1000), Math.round(after * 1000)]);
  }
  console.log(
    'H.264 copy boundary gaps (control, corrected ms)',
    gaps,
    'packet hashes, PTS/DTS, audio, long gap and EOF unchanged',
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
