import { execFileSync } from 'node:child_process';
import { constants, writeSync } from 'node:fs';
import { appendFile, copyFile, lstat, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fixtureH264Encoder } from '../e2e-platform.mjs';
import { sha256 } from './capture-fixtures.mjs';

export const delay = 1.25;
const sampleRate = 16000;
const seconds = 32;
const sides = ['primary', 'secondary'];
export const audioFiles = root => sides.map(side => join(root, side + '.mp4'));

// Never forward the command, signal text, path or stderr. An exit alone does
// not identify an encoder fault.
function failure(error) {
  if (error.code === 'ETIMEDOUT') return 'timeout';
  if (error.code === 'ENOSPC' || /No space left on device/i.test(String(error.stderr))) return 'no-space';
  if (error.code === 'ENOENT') return 'missing';
  if (error.code === 'EACCES') return 'permission';
  if (error.signal) return ['SIGTERM', 'SIGKILL', 'SIGABRT', 'SIGSEGV'].includes(error.signal)
    ? 'signal-' + error.signal : 'signal-other';
  // 187 alone does not identify VideoToolbox. Only emit a fixed stage
  // for an explicit h264_videotoolbox diagnostic (FFmpeg n8.1.2).
  if (error.status === 187) {
    const diagnostic = /^\[h264_videotoolbox @ 0x[0-9a-fA-F]+\] (Cannot create compression session|Cannot prepare encoder|Cannot encode frame|Error flushing frames): -?\d+\r?$/m.exec(String(error.stderr));
    switch (diagnostic?.[1]) {
      case 'Cannot create compression session': return 'exit-187-vt-session-create';
      case 'Cannot prepare encoder': return 'exit-187-vt-prepare';
      case 'Cannot encode frame': return 'exit-187-vt-frame';
      case 'Error flushing frames': return 'exit-187-vt-flush';
    }
  }
  if (Number.isInteger(error.status) && error.status > 0 && error.status <= 255)
    return 'exit-' + error.status;
  return 'other';
}

async function encode(args) {
  const { ffmpegPath } = await import('../media-tool-paths.mjs');
  execFileSync(ffmpegPath, args, { timeout: 60000, stdio: 'pipe' });
}

export async function generateAudioPair(root, report = console.log, run = encode) {
  // Aperiodic amplitude and waveform give the correlator a unique match.
  const pcm = Buffer.alloc(sampleRate * seconds * 2);
  let seed = 42;
  let gain = 1;
  for (let i = 0; i < pcm.length / 2; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    if (i % 3200 === 0) gain = 0.05 + (0.9 * seed) / 2 ** 32;
    pcm.writeInt16LE(Math.round((seed / 2 ** 31 - 1) * gain * 20000), i * 2);
  }
  for (const [index, source] of audioFiles(root).entries()) {
    const started = performance.now();
    let phase = 'pcm';
    const status = result => 'AUDIO ' + sides[index] + ' ' + phase + ' ' + result +
      ' elapsed_ms=' + Math.min(999999, Math.round(performance.now() - started));
    try {
      const audio = index === 0 ? pcm : Buffer.concat([Buffer.alloc(sampleRate * delay * 2), pcm]);
      // Delayed input outlasts the output; a file avoids a pipe EPIPE.
      const input = source + '.pcm';
      await writeFile(input, audio, { flag: 'wx' });
      phase = 'encode';
      await run([
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        's16le',
        '-ar',
        String(sampleRate),
        '-ac',
        '1',
        '-i',
        input,
        '-f',
        'lavfi',
        '-i',
        'color=c=blue:s=160x90:r=10',
        '-map',
        '1:v',
        '-map',
        '0:a',
        '-c:v',
        fixtureH264Encoder,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-t',
        String(seconds),
        source,
      ]);
      phase = 'output';
      await requireFile(source);
      report(status('pass'));
    } catch (error) {
      const line = status(failure(error));
      report(line);
      throw new Error(line);
    }
  }
}

async function requireFile(file) {
  const stat = await lstat(file);
  if (!stat.isFile() || stat.size === 0) throw Error('Invalid audio fixture');
}

export async function pairPin(directory) {
  if (!(await lstat(directory)).isDirectory()) throw Error('Invalid audio fixture directory');
  const hashes = [];
  for (const file of audioFiles(directory)) {
    await requireFile(file);
    hashes.push(await sha256(file));
  }
  return hashes.join(':');
}

export function requireUpgradeRunner(env, platform) {
  if (platform !== 'darwin' || env.RUNNER_ENVIRONMENT !== 'github-hosted' || !env.RUNNER_TEMP ||
      (!env.E2E_APP_PATH && env.GITHUB_EVENT_NAME !== 'pull_request'))
    throw Error('Expected isolated Mac upgrade environment');
}

function upgradeDirectory() {
  requireUpgradeRunner(process.env, process.platform);
  return join(process.env.RUNNER_TEMP, 'upgrade-audio-pair');
}

export function requireAudioPin(pin) {
  if (typeof pin !== 'string' || !/^[a-f0-9]{64}:[a-f0-9]{64}$/.test(pin))
    throw Error('Invalid upgrade audio hashes');
  return pin;
}

// Preparation precedes both the source suite and the creation of an installed
// app. This separate guard never authorizes consuming fixtures during dispatch.
export async function prepareUpgradeAudio(env, platform, arch, report, run) {
  const pr = env.GITHUB_EVENT_NAME === 'pull_request';
  const release = env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.GITHUB_REF === 'refs/heads/main';
  if (platform !== 'darwin' || arch !== 'arm64' || env.RUNNER_ENVIRONMENT !== 'github-hosted' ||
      (!pr && !release) || !isAbsolute(env.RUNNER_TEMP || '') || !isAbsolute(env.GITHUB_OUTPUT || '') ||
      env.E2E_APP_PATH || env.UPGRADE_AUDIO_SHA256 ||
      !(await lstat(env.GITHUB_OUTPUT)).isFile()) throw Error('Expected fresh Mac preparation step');
  const directory = join(env.RUNNER_TEMP, 'upgrade-audio-pair');
  await mkdir(directory, { mode: 0o700 });
  // Do not fall back to PATH or an environment-selected encoder.
  const verified = join('.cache', 'media-tools', 'darwin-arm64', 'ffmpeg');
  await generateAudioPair(directory, report, run ?? (args =>
    execFileSync(verified, args, { timeout: 60000, stdio: 'pipe' })));
  const pin = requireAudioPin(await pairPin(directory));
  await appendFile(env.GITHUB_OUTPUT, 'sha256=' + pin + '\n');
}

export async function verifyUpgradePair(directory = upgradeDirectory(), pin = process.env.UPGRADE_AUDIO_SHA256) {
  requireAudioPin(pin);
  if ((await pairPin(directory)) !== pin) throw Error('Upgrade audio identity mismatch');
}

export async function copyUpgradePair(root, directory = upgradeDirectory(), pin = process.env.UPGRADE_AUDIO_SHA256) {
  await verifyUpgradePair(directory, pin);
  const dest = audioFiles(root);
  for (const [i, file] of audioFiles(directory).entries())
    await copyFile(file, dest[i], constants.COPYFILE_EXCL);
  await verifyUpgradePair(root, pin);
}

// No Electron, profile or application data. Probe three independent pairs;
// the actual upgrade always generates its own pair in a fresh directory.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length === 3 && process.argv[2] === '--prepare-upgrade') {
      await prepareUpgradeAudio(process.env, process.platform, process.arch,
        line => writeSync(3, line + '\n'));
    } else if (process.argv.length === 2) {
      for (let i = 1; i <= 3; i++) {
        const dir = await mkdtemp(join(tmpdir(), 'audio-probe-'));
        try {
          await generateAudioPair(dir, line => console.log('pair=' + i + ' ' + line));
        } finally {
          await rm(dir, { recursive: true, force: true });
        }
      }
    } else throw Error('Unsupported mode');
  } catch {
    console.error('Audio fixture preparation failed');
    process.exitCode = 1;
  }
}
