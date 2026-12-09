import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const harness = 'scripts/e2e-live-capture.mjs';
assert.equal(execFileSync('git', ['hash-object', harness], { encoding: 'utf8' }).trim(),
  '2badfd9418dd40bd411092ac326ab6287caf5254');
const original = readFileSync(harness, 'utf8');
const begin = original.indexOf('execFileSync(ffmpegPath, [');
const end = original.indexOf('const feeds = new Map();');
assert.ok(begin > 0 && end > begin);
const root = await mkdtemp(join(tmpdir(), 'fixed-capture-inputs-'));
const copy = 'scripts/.diagnostic-live-fixed-inputs.mjs';
// Both launches use the same generated files. All subsequent transport and
// persistence assertions are the original bytes of the pinned E2E.
const setup = `
const files = [microphoneFixture, cameraFixture, fixture];
if (process.env.CAPTURE_FIXTURE_MODE === 'create') {
${original.slice(begin, end)}
  for (const file of files)
    await fs.copyFile(file, path.join(process.env.CAPTURE_FIXTURE_DIR, path.basename(file)));
} else {
  for (const file of files)
    await fs.copyFile(path.join(process.env.CAPTURE_FIXTURE_DIR, path.basename(file)), file);
}
`;
writeFileSync(copy, original.slice(0, begin) + setup + original.slice(end), { flag: 'wx' });
try {
  const packaged = process.env.CAPTURE_PACKAGED_APP;
  assert.ok(packaged);
  let succeeded = true;
  for (const mode of ['create', 'reuse']) {
    const label = mode === 'create' ? 'unpackaged' : 'packaged';
    const env = { ...process.env, CAPTURE_FIXTURE_DIR: root, CAPTURE_FIXTURE_MODE: mode,
      E2E_CAPTURE_TRACE: '1', E2E_SCREENSHOT_DIR: join(root, label) };
    if (mode === 'reuse') env.E2E_APP_PATH = packaged;
    else delete env.E2E_APP_PATH;
    let log;
    try {
      log = execFileSync(process.execPath, [copy], {
        env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 6 * 60_000,
        maxBuffer: 12 * 1024 * 1024,
      });
    } catch (error) {
      succeeded = false;
      log = (error.stdout ?? '') + '\n' + (error.stderr ?? '');
      console.log(label, 'exit', error.status, 'signal', error.signal);
    }
    // Output only marked synthetic metrics. Raw process output stays in the job.
    for (const line of log.split('\n')) {
      if (/^(Continuous live playback: |Live capture (presentation events|producer\/buffer trace): |Live capture E2E passed$)/.test(line))
        console.log(label, line);
    }
    if (!log.includes('Live capture E2E passed')) succeeded = false;
  }
  for (const file of ['microphone.wav', 'camera.y4m', 'network.mp4'])
    console.log(file, createHash('sha256').update(readFileSync(join(root, file))).digest('hex'));
  assert.ok(succeeded, 'Both independent capture runs must pass every original assertion.');
} finally {
  await rm(copy, { force: true });
  await rm(root, { recursive: true, force: true });
}
