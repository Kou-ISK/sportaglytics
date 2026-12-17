// macOS PR diagnostic. Exercise the compiled network command on identical
// unpaced synthetic MPEG-TS bytes. This is separate from real-time live E2E.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ffmpegPath, ffprobePath } from './media-tool-paths.mjs';

const { buildCaptureCommand, parseCompletedSegments } = createRequire(
  import.meta.url,
)('../build/electron/src/liveCapture/captureCommand.js');
assert.equal(process.platform, 'darwin');
const root = mkdtempSync(path.join(tmpdir(), 'network-workers-'));
const server = createServer();

async function measure(name, args) {
  const cwd = path.join(root, name);
  mkdirSync(cwd);
  const start = performance.now();
  const child = spawn(ffmpegPath, args, {
    cwd,
    stdio: 'ignore',
    timeout: 45000,
  });
  let peak = null;
  // Sample only this process. Some runners cannot enumerate Mach threads;
  // report null there without seeking privileges or logging process details.
  const timer = setInterval(() => {
    if (child.exitCode !== null || !child.pid) return;
    try {
      const rows = execFileSync('/bin/ps', ['-M', '-p', String(child.pid)], {
        encoding: 'utf8',
        timeout: 500,
        stdio: ['ignore', 'pipe', 'ignore'],
      })
        .trim()
        .split('\n');
      if (rows.length > 1) peak = Math.max(peak ?? 0, rows.length - 1);
    } catch {
      clearInterval(timer);
    }
  }, 100);
  try {
    const [code] = await once(child, 'close');
    assert.equal(code, 0, name + ' failed to record');
  } finally {
    clearInterval(timer);
  }
  const elapsed = performance.now() - start;
  const segments = parseCompletedSegments(
    readFileSync(path.join(cwd, 'segments.csv'), 'utf8'),
  );
  let frames = 0;
  for (const segment of segments) {
    const { streams } = JSON.parse(
      execFileSync(
        ffprobePath,
        [
          '-v',
          'error',
          '-count_packets',
          '-show_entries',
          'stream=codec_name,nb_read_packets,width,height',
          '-of',
          'json',
          segment.file,
        ],
        { cwd, encoding: 'utf8' },
      ),
    );
    const video = streams.find((s) => s.codec_name === 'h264');
    assert.equal(video.width, 1280);
    assert.equal(video.height, 720);
    assert.ok(streams.some((s) => s.codec_name === 'aac'));
    frames += Number(video.nb_read_packets);
  }
  assert.ok(frames >= 360, 'full synthetic stream must survive capture');
  console.log('Synthetic network capture', name, {
    sampledPeakThreads: peak,
    frames,
    elapsedMs: Math.round(elapsed),
    mediaSecondsPerSecond: Number(
      (((frames / 30) * 1000) / elapsed).toFixed(2),
    ),
  });
  return { frames, starts: segments.map((s) => s.start) };
}

try {
  const ts = execFileSync(
    ffmpegPath,
    [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=blue:s=1280x720:r=30:d=12',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=880:duration=12',
      '-c:v',
      'h264_videotoolbox',
      '-g',
      '60',
      '-c:a',
      'aac',
      '-shortest',
      '-f',
      'mpegts',
      'pipe:1',
    ],
    { maxBuffer: 16 * 1024 * 1024, timeout: 30000 },
  );
  server.on('request', (_, response) => {
    response.writeHead(200, {
      'Content-Type': 'video/mp2t',
      'Content-Length': ts.length,
    });
    response.end(ts);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/live.ts';
  const args = buildCaptureCommand(
    { id: 'one', name: 'Synthetic', kind: 'network', url },
    '720p',
  );
  const control = args.slice();
  const index = control.indexOf('-threads:v');
  assert.ok(index > 0 && index + 3 < control.indexOf('-i'));
  assert.deepEqual(control.splice(index, 4), [
    '-threads:v',
    '2',
    '-filter_threads',
    '1',
  ]);
  const old = await measure('automatic', control);
  const limited = await measure('bounded', args);
  assert.deepEqual(limited, old);
} finally {
  server.close();
  rmSync(root, { recursive: true, force: true });
}
