import { quitCaptureFixture } from './e2e-capture-quit.mjs';
import { observeMedia, packetEvidence } from './macos/capture-boundary-evidence.mjs';
import { captureReturnEvidence, showCaptureWindow, traceCaptureFragments, fragmentEvidence, trackCaptureSource } from './macos/capture-fragment-trace.mjs';
import { captureWaitReport, captureWaitTiming, capturePipelineTiming, pendingUnderflows } from './macos/capture-wait-report.mjs';
import { writeSync } from 'node:fs';
import assert from 'node:assert/strict';
import { captureFixtures } from './macos/capture-fixtures.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { _electron as electron } from 'playwright';
import { expect } from 'playwright/test';
import {
  getElectronLaunchOptions,
  observeElectronErrors,
} from './e2e-electron-launch.mjs';
import { fixtureH264Encoder } from './e2e-platform.mjs';
import { ffmpegPath, ffprobePath } from './media-tool-paths.mjs';


if (process.argv.includes('--capture-expired-control')) {
  for (const option of ['--native-recording-fields', '--state-text', '--capture-clock'])
    assert.ok(process.argv.includes(option), '--capture-expired-control requires ' + option);
}

const checkpoint = (stage) => {
  if (process.argv.includes('--report-capture-phases'))
    writeSync(3, 'START capture-' + stage + '\n');
};
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'live-capture-'));
const artifacts = path.resolve(
  process.env.E2E_SCREENSHOT_DIR ?? 'output/playwright',
  'live-capture',
);
await fs.mkdir(artifacts, { recursive: true });
const pkg = path.join(root, 'live.stpkg');
const fixture = path.join(root, 'network.mp4');
const cameraFixture = path.join(root, 'camera.y4m');
const microphoneFixture = path.join(root, 'microphone.wav');
checkpoint('fixtures');
await captureFixtures({
  mode: process.env.RELEASE_CAPTURE_INPUTS,
  directory: process.env.RUNNER_TEMP && path.join(process.env.RUNNER_TEMP, 'release-capture-inputs'),
  files: [microphoneFixture, cameraFixture, fixture],
  generate() {
    execFileSync(ffmpegPath, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:sample_rate=48000:duration=2',
      '-c:a',
      'pcm_s16le',
      microphoneFixture,
    ]);
    execFileSync(ffmpegPath, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=1280x720:rate=30',
      '-t',
      '2',
      '-pix_fmt',
      'yuv420p',
      '-f',
      'yuv4mpegpipe',
      cameraFixture,
    ]);
    execFileSync(ffmpegPath, [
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
      fixtureH264Encoder,
      '-g',
      '60',
      '-c:a',
      'aac',
      '-shortest',
      fixture,
    ]);
  },
});
const feeds = new Map();
const server = createServer((request, response) => {
  if (request.url === '/unavailable.ts') {
    response.writeHead(503).end();
    return;
  }
  response.writeHead(200, { 'Content-Type': 'video/mp2t' });
  const process = spawn(
    ffmpegPath,
    [
      '-v',
      'error',
      '-re',
      '-stream_loop',
      '-1',
      '-i',
      fixture,
      '-c',
      'copy',
      '-f',
      'mpegts',
      'pipe:1',
    ],
    { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true },
  );
  feeds.set(process, response);
  process.stdout.pipe(response);
  response.on('close', () => {
    process.kill();
    feeds.delete(process);
  });
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
assert.ok(address && typeof address === 'object');
const url = `http://fixture:synthetic-password@127.0.0.1:${address.port}/live.ts`;
checkpoint('launch');
let app = await electron.launch(
  getElectronLaunchOptions(path.join(root, 'profile'), [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    `--use-file-for-fake-video-capture=${cameraFixture}`,
    `--use-file-for-fake-audio-capture=${microphoneFixture}`,
  ]),
);
observeElectronErrors(app);
app.context().setDefaultTimeout(15000);
let capture;
let nativeInterval, phaseRows, mixed, checkMixed;
let scenarioFailed = false;
let main;
let timeline;
const waitForCapture = async (predicate, timeout = 60000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const state = await capture.evaluate(() =>
      window.electronAPI.liveCapture.getState(),
    );
    if (predicate(state)) return state;
    await delay(500);
  }
  throw new Error('Capture state did not reach expected condition');
};
const findWindow = async (fragment) => {
  for (let attempt = 0; attempt < 150; attempt++) {
    const found = app.windows().find((page) => page.url().includes(fragment));
    if (found) return found;
    await delay(100);
  }
  throw new Error(`Window did not open: ${fragment}`);
};
try {
  main = await app.firstWindow();
  main.on('pageerror', (error) =>
    console.error('Package renderer error:', error.message),
  );
  await main.evaluate(() =>
    localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
  );
  const delayLocalFragment = process.argv.includes('--delay-local-fragment');
  // Observe first-run waits on the state-text path too, without injecting delay.
  const traceFragments = delayLocalFragment || !process.argv.includes('--native-recording-fields') ||
    process.argv.includes('--state-text') || process.argv.includes('--trace-native-fragments');
  if (traceFragments) await main.addInitScript(trackCaptureSource);
  await main.reload();
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, pkg);
  await main
    .getByRole('button', { name: 'ライブキャプチャ', exact: true })
    .click();
  checkpoint('window');
  capture = await findWindow('#/live-capture');
  await capture
    .getByRole('button', { name: '録画を開始', exact: true })
    .waitFor();
  await capture
    .getByRole('button', { name: 'カメラ・音声を確認', exact: true })
    .click();
  // Device enumeration can change menu geometry. Require a committed
  // selection and a closed listbox before touching the next control.
  for (const [label, choice] of [
    ['録画画質', '最大720p / 30fps'],
    ['音声入力', '既定の音声入力'],
  ]) {
    const field = capture.getByLabel(label, { exact: true });
    await field.click();
    const list = capture.getByRole('listbox', { includeHidden: true });
    const option = list.getByRole('option', { name: choice, exact: true });
    await expect(option).toBeVisible();
    await option.press('Enter');
    await list.waitFor({ state: 'detached' });
    await expect(field).toHaveText(choice);
  }
  assert.equal(
    await main.evaluate(() => window.electronAPI.liveCapture.getState()),
    null,
  );
  assert.equal(
    await main.evaluate(async () => {
      try {
        await window.electronAPI.liveCapture.authorizeDevices();
        return false;
      } catch {
        return true;
      }
    }),
    true,
    'a package renderer cannot obtain capture device permissions',
  );
  await capture
    .getByRole('button', { name: '映像入力を追加', exact: true })
    .click();
  await capture
    .getByRole('button', { name: 'IP映像', exact: true })
    .nth(1)
    .click();
  await capture.getByLabel('配信URL').fill(url);
  await capture
    .getByRole('button', { name: '映像入力を追加', exact: true })
    .click();
  await capture
    .getByRole('button', { name: 'IP映像', exact: true })
    .nth(2)
    .click();
  await capture
    .getByLabel('配信URL')
    .nth(1)
    .fill(`http://127.0.0.1:${address.port}/unavailable.ts`);
  assert.equal(
    await capture.evaluate(
      async () => (await window.electronAPI.liveCapture.capabilities()).network,
    ),
    true,
  );
  await capture.evaluate(() => {
    const Original = window.MediaRecorder;
    globalThis.captureRecorderStats = [];
    globalThis.readCaptureRecorderStats = () =>
      globalThis.captureRecorderStats.map((read) => read());
    window.MediaRecorder = class extends Original {
      constructor(stream, options) {
        super(stream, options);
        globalThis.firstCaptureStream ??= stream;
        const stats = {
          mime: this.mimeType,
          chunks: 0,
          bytes: 0,
          settings: stream.getVideoTracks().map((track) => ({
            width: track.getSettings().width,
            height: track.getSettings().height,
            frameRate: track.getSettings().frameRate,
          })),
        };
        const started = performance.now();
        globalThis.captureRecorderStats.push(() => ({
          ...stats,
          elapsedMs: Math.round(performance.now() - started),
          state: this.state,
          tracks: stream.getTracks().map((track) => ({
            kind: track.kind,
            ready: track.readyState,
            enabled: track.enabled,
            muted: track.muted,
          })),
          previewFrames:
            [...document.querySelectorAll('video')]
              .find((video) => video.srcObject === stream)
              ?.getVideoPlaybackQuality().totalVideoFrames ?? null,
        }));
        this.addEventListener('error', (event) => {
          stats.error = event.error?.name ?? 'unknown';
        });
        this.addEventListener('dataavailable', (event) => {
          stats.firstChunkMs ??= Math.round(performance.now() - started);
          stats.chunks++;
          stats.bytes += event.data.size;
        });
      }
    };
  });
  await capture
    .getByRole('button', { name: '録画を開始', exact: true })
    .click();
  checkpoint('recorded-segments');
  await waitForCapture((state) => {
    if (state?.inputs.length !== 3) return false;
    for (const input of state.inputs.slice(0, 2)) {
      assert.notEqual(
        input.phase,
        'disconnected',
        `Required ${input.kind} input disconnected after ${input.segmentCount} segments`,
      );
    }
    return (
      state.inputs.slice(0, 2).every((input) => input.segmentCount >= 5) &&
      state.inputs[2].phase === 'disconnected'
    );
  });
  console.log(
    'USB fake camera and HTTP input record with audio; an unavailable input does not block coding',
  );
  // The preview is only a consumer. Check the real recorder, mic and frames,
  // without using document.visibilityState (throttling is disabled here).
  const suspendedPreview = async () => {
    await capture.waitForFunction(() =>
      !document.querySelector('video') &&
      !globalThis.previousPreview?.srcObject,
    );
    const [recorder] = await capture.evaluate(() => globalThis.readCaptureRecorderStats());
    assert.equal(recorder.state, 'recording');
    assert.equal(recorder.previewFrames, null);
    for (const kind of ['video', 'audio']) {
      assert.ok(recorder.tracks.some(track =>
        track.kind === kind && track.ready === 'live' && track.enabled && !track.muted),
        'hidden controls must keep the ' + kind + ' track live');
    }
    return recorder;
  };
  const restoredPreview = async () => {
    await capture.waitForFunction(() => {
      const video = document.querySelector('video');
      return video && video.srcObject === globalThis.firstCaptureStream &&
        !video.paused && video.getVideoPlaybackQuality().totalVideoFrames > 0;
    });
    return capture.evaluate(() => {
      globalThis.previousPreview = document.querySelector('video');
      return globalThis.previousPreview.getVideoPlaybackQuality().totalVideoFrames;
    });
  };
  const hiddenStart = await suspendedPreview();
  checkpoint('timeline');
  await main.locator('#video_0 video').waitFor({ timeout: 20000 });
  timeline = await findWindow('#/timeline');
  const ownerCapture = await main.evaluate(() => window.electronAPI.liveCapture.getState());
  console.log('Package capture access:', Boolean(ownerCapture));
  assert.ok(ownerCapture, 'active package owner must receive the recording session');
  assert.ok(ownerCapture.packagePath === await fs.realpath(pkg),
    'capture snapshot and opened package must use the same canonical path');
  assert.ok(ownerCapture.id && ownerCapture.phase === 'recording' &&
    Number.isFinite(ownerCapture.elapsedSeconds) && ownerCapture.elapsedSeconds > 0,
    'recording owner must publish its session ID and elapsed clock');
  await timeline.evaluate(() => {
    window.electronAPI.timelineWindow.sendCommand({ type: 'request-sync' });
  });
  await timeline
    .getByRole('button', { name: 'ライブ位置', exact: true })
    .waitFor();
  await timeline.evaluate(() => {
    globalThis.captureClock = null;
    window.electronAPI.timelineWindow.onClock((clock) => {
      globalThis.captureClock = clock;
    });
    window.electronAPI.timelineWindow.sendCommand({ type: 'request-sync' });
  });
  // Review/coding uses the saved package clock, across several physical recording segments.
  const pause = main.getByRole('button', { name: '一時停止', exact: true });
  if (await pause.count()) await pause.click({ force: true });
  const seek = async (time) => {
    await timeline.evaluate(
      (value) =>
        window.electronAPI.timelineWindow.sendCommand({
          type: 'seek',
          time: value,
        }),
      time,
    );
    await timeline.waitForFunction(
      (value) => Math.abs(globalThis.captureClock?.currentTime - value) < 0.02,
      time,
    );
  };
  checkpoint('paused-seek');
  await seek(3);
  await delay(2500);
  assert.ok(
    Math.abs(
      (await timeline.evaluate(() => globalThis.captureClock?.currentTime)) - 3,
    ) < 0.05,
    'recording growth must not move a paused review cursor',
  );
  checkpoint('code-window');
  await capture.evaluate(() =>
    window.electronAPI.codingPanelWindow.openWindow(),
  );
  const code = await findWindow('#/coding-panel');
  await code.getByRole('button', { name: 'コード', exact: true }).waitFor();
  await code.evaluate(() => {
    window.electronAPI.codingPanelWindow.sendCommand({
      type: 'layout-updated',
      layout: {
        id: 'capture-code',
        name: 'Capture code',
        canvasWidth: 400,
        canvasHeight: 200,
        buttons: [
          {
            id: 'event',
            type: 'action',
            name: 'Live event',
            x: 20,
            y: 20,
            width: 150,
            height: 60,
            hotkey: 'Q',
          },
        ],
      },
    });
    window.electronAPI.codingPanelWindow.sendCommand({
      type: 'set-mode',
      mode: 'code',
    });
  });
  const button = code.locator('[data-code-window-button="event"]');
  checkpoint('live-position');
  await button.waitFor();
  await timeline
    .getByRole('button', { name: 'ライブ位置', exact: true })
    .click();
  await timeline.waitForFunction(() => globalThis.captureClock?.isPlaying);
  checkpoint('decoder-ready');
  await main.waitForFunction(() => {
    const video = document.querySelector('#video_0 video');
    return video?.readyState >= 3 && !video.seeking && !video.paused;
  });
  await delay(750);
  await main.evaluate(() => {
    globalThis.initialCaptureVideo = document.querySelector('#video_0 video');
    globalThis.captureOperations = [{ step: 'arm', at: performance.now() }];
    globalThis.initialCaptureTime = globalThis.initialCaptureVideo.currentTime;
    globalThis.initialCaptureSource = globalThis.initialCaptureVideo.currentSrc;
    const observation = new AbortController();
    globalThis.stopCaptureEvents = () => observation.abort();
    globalThis.captureTransitions = [];
    globalThis.captureWaiting = 0;
    globalThis.captureWaits = [];
    globalThis.captureEmptied = 0;
    globalThis.captureTrace = [];
    const receive = (state) => {
      if (state) globalThis.captureSnapshot = state;
    };
    globalThis.stopCaptureTraceState =
      window.electronAPI.liveCapture.onState(receive);
    void window.electronAPI.liveCapture
      .getState()
      .then(receive)
      .catch(() => undefined);
    const sample = () => {
      const video = globalThis.initialCaptureVideo;
      const state = globalThis.captureSnapshot;
      const quality = video.getVideoPlaybackQuality();
      const end = video.buffered.length
        ? video.buffered.end(video.buffered.length - 1)
        : null;
      return {
        wallMs: performance.now(),
        visibility: document.visibilityState,
        sameSource: video.currentSrc === globalThis.initialCaptureSource,
        totalVideoFrames: quality.totalVideoFrames,
        droppedVideoFrames: quality.droppedVideoFrames,
        videoTime: video.currentTime,
        bufferedEnd: end,
        readyState: video.readyState,
        seeking: video.seeking,
        availableEnd: state?.availableEndSeconds,
        elapsed: state?.elapsedSeconds,
        inputs: state?.inputs.map((input) => ({
          id: input.id,
          phase: input.phase,
          segments: input.segmentCount,
          recordedSeconds: input.recordedSeconds,
        })),
      };
    };
    globalThis.captureTraceTimer = setInterval(() => {
      globalThis.captureTrace.push(sample());
    }, 500);
    const record = (event) => {
      const video = globalThis.initialCaptureVideo;
      const state = sample();
      // Both timestamps use the document's monotonic clock. The frame counters
      // describe the browser's presentation, not a decoded audio queue.
      const transition = {
        event: event.type,
        eventMs: event.timeStamp,
        handledMs: state.wallMs,
        time: state.videoTime,
        readyState: state.readyState,
        seeking: state.seeking,
        visibility: state.visibility,
        sameSource: state.sameSource,
        totalVideoFrames: state.totalVideoFrames,
        droppedVideoFrames: state.droppedVideoFrames,
      };
      if (globalThis.captureTransitions.length === 80) globalThis.captureTransitions.shift();
      globalThis.captureTransitions.push(transition);
      if (event.type === 'emptied') globalThis.captureEmptied++;
      if (event.type !== 'waiting') return;
      globalThis.captureWaiting++;
      globalThis.captureWaits.push({
        ...transition,
        ranges: Array.from({ length: video.buffered.length }, (_, i) => [
          video.buffered.start(i), video.buffered.end(i),
        ]),
        producer: state,
      });
    };
    for (const type of ['waiting', 'playing', 'seeking', 'seeked', 'emptied', 'stalled'])
      globalThis.initialCaptureVideo.addEventListener(type, record, { signal: observation.signal });
    document.addEventListener('visibilitychange', record, { signal: observation.signal });
  });
  const finishMedia = traceFragments ? await observeMedia(main) : undefined;
  if (traceFragments) await main.evaluate(traceCaptureFragments, delayLocalFragment);
  // Mark command boundaries on the same renderer clock as event.timeStamp.
  // The wait handler can run much later, including after the window reappears.
  const operation = (step) => main.evaluate((name) => {
    globalThis.captureOperations.push({ step: name, at: performance.now() });
    if (name === 'show') return performance.timeOrigin;
  }, step);
  checkpoint('record-start');
  await operation('start');
  await code.bringToFront();
  await button.click();
  await button.locator('svg').waitFor();
  assert.equal(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((window) =>
          window.webContents.getURL().includes('#/live-capture'),
        )
        ?.isVisible(),
    ),
    false,
    'capture controls stay hidden while coding',
  );
  await app.evaluate(({ BrowserWindow }, url) => {
    BrowserWindow.getAllWindows()
      .find((window) => window.webContents.getURL() === url)
      ?.hide();
  }, main.url());
  await operation('hidden');
  const liveStart = await timeline.evaluate(
    () => globalThis.captureClock.currentTime,
  );
  // Only the explicit --delay-local-fragment scenario holds a response.
  if (traceFragments) await main.evaluate(() => globalThis.armFragmentObservation());
  checkpoint('playback');
  const longPlayback = process.argv.includes('--long-playback');
  await delay(longPlayback ? 120000 : 25000);
  checkpoint('record-end');
  await operation('stop');
  await code.keyboard.press('q');
  await button.locator('svg').waitFor({ state: 'detached' });
  const rendererOrigin = await operation('show');
  await app.evaluate(showCaptureWindow, {
    url: main.url(), origin: traceFragments ? rendererOrigin : undefined,
  });
  const liveEnd = await timeline.evaluate(
    () => globalThis.captureClock.currentTime,
  );
  checkpoint('read-playback');
  const { observedUntil, visibilityAtEnd, ...playback } = await main.evaluate(() => {
    clearInterval(globalThis.captureTraceTimer);
    globalThis.stopCaptureTraceState?.();
    globalThis.stopCaptureEvents();
    const observedUntil = performance.now();
    const video = document.querySelector('#video_0 video');
    return {
      sameElement:
        globalThis.initialCaptureVideo ===
        document.querySelector('#video_0 video'),
      source: document
        .querySelector('#video_0 video')
        ?.currentSrc?.startsWith('blob:'),
      sameSource: video.currentSrc === globalThis.initialCaptureSource,
      observedUntil,
      visibilityAtEnd: document.visibilityState,
      operations: globalThis.captureOperations,
      transitions: globalThis.captureTransitions,
      emptied: globalThis.captureEmptied,
      waiting: globalThis.captureWaiting,
      playedSeconds:
        document.querySelector('#video_0 video').currentTime -
        globalThis.initialCaptureTime,
      waits: globalThis.captureWaits,
      trace: globalThis.captureTrace,
      error: document.querySelector('#video_0 video')?.error?.message,
    };
  });
  if (playback.waits.length) console.log('Capture wait windows:', JSON.stringify(captureWaitReport(playback)));
  let pipelineDetail;
  if (traceFragments) {
    const fragments = await main.evaluate(() => globalThis.finishCaptureFragments());
    const wait = playback.waits.find(event => !event.seeking);
    console.log('Local fragment timing (renderer ms, media s):',
      JSON.stringify(fragmentEvidence(fragments, wait)));
    const stalled = playback.waits.filter(e => !e.seeking).slice(0, 8);
    const media = await finishMedia(stalled.map(e => e.eventMs));
    if (stalled.length) console.log('Outstanding buffering by wait:', JSON.stringify(
      stalled.map(e => ({ time: e.time, pending: pendingUnderflows(e, media) })),
    ));
    console.log('Media buffering:', JSON.stringify(media));
    if (wait) pipelineDetail = capturePipelineTiming(wait, fragments, media);
    // Read the passive listener after both the playback and media samples.
    // A missing show notification is not a reason to wait or to retry.
    const native = await app.evaluate(() => globalThis.takeCaptureReturn?.()).catch(() => null);
    console.log('Live window return (ms relative to show request, visibility 1=visible):',
      JSON.stringify(captureReturnEvidence({ ...playback, observedUntil, visibilityAtEnd }, fragments, native, wait)));
    const maxMs = values => values.length ? Math.round(Math.max(...values)) : null;
    console.log('Live renderer timing (ms):', JSON.stringify({
      maxPresentationCallbackDelay: maxMs(fragments.frames.map(f => f.callbackMs - f.at)),
      maxPresentationInterval: maxMs(fragments.frames.slice(1).map((f, i) => f.at - fragments.frames[i].at)),
      maxUpdateDispatchDelay: maxMs(fragments.mse.filter(e => e.phase === 'updateend')
        .map(e => e.handledMs - e.at)),
      maxHeaderDelay: maxMs(fragments.reads.filter(r => Number.isFinite(r.headers))
        .map(r => r.headers - r.at)),
    }));
    // Run ffprobe only after the live sample. Never replace the original
    // waiting assertion with a probe failure or log the synthetic paths.
    try {
      const clips = await main.evaluate(() => globalThis.captureSnapshot.mediaAngles[0].clips);
      const target = wait?.time ?? fragments.mse.find(e => e.phase === 'append')?.offset;
      assert.ok(Number.isFinite(target) && clips.length > 1);
      console.log('Primary packet boundaries (ms):',
        JSON.stringify(packetEvidence(ffprobePath, ownerCapture.packagePath, clips, target)));
    } catch {
      console.log('Primary packet boundaries unavailable');
    }
  }
  const { trace, transitions, ...playbackSummary } = playback;
  console.log('Continuous live playback:', JSON.stringify(playbackSummary));
  if (process.env.RELEASE_CAPTURE_INPUTS && process.env.GITHUB_STEP_SUMMARY) {
    const nonSeek = playback.waits.filter(wait => !wait.seeking).length;
    const identity = playback.sameElement && playback.source && playback.sameSource;
    await fs.appendFile(process.env.GITHUB_STEP_SUMMARY,
      `Capture clock ${Number(liveEnd-liveStart).toFixed(3)} s, video ${Number(playback.playedSeconds).toFixed(3)} s, non-seek waiting ${nonSeek}, emptied ${Number(playback.emptied)}, same element/source ${Boolean(identity)}.\n`);
  }
  if (process.env.E2E_CAPTURE_TRACE === '1' || !playback.sameSource ||
      playback.waits.some((wait) => !wait.seeking)) {
    console.log('Live capture presentation events:', JSON.stringify(transitions));
    console.log('Live capture producer/buffer trace:', JSON.stringify(trace));
  }
  checkpoint('clock');
  assert.ok(
    liveEnd - liveStart > (longPlayback ? 115 : 20),
    'package clock advances while coding is focused',
  );
  checkpoint('source');
  assert.equal(
    playback.sameElement,
    true,
    'a segment boundary must not recreate the decoder',
  );
  assert.equal(
    playback.source,
    true,
    'live recording uses one continuous MediaSource',
  );
  assert.equal(playback.sameSource, true, 'the recorded MediaSource URL must stay attached');
  assert.equal(playback.emptied, 0);
  checkpoint('nonseek-waiting');
  const firstWait = playback.waits.find((wait) => !wait.seeking);
  if (firstWait && process.argv.includes('--report-capture-phases')) {
    // Never publish device labels, paths, errors or the full trace.
    const ms = (seconds) => Number.isFinite(seconds) && Math.abs(seconds) <= 60
      ? Math.round(seconds * 1000) : 'unknown';
    const range = firstWait.ranges.find(([start,end]) =>
      start <= firstWait.time && firstWait.time <= end);
    const ahead = range ? range[1] - firstWait.time : NaN;
    const available = firstWait.producer.availableEnd - firstWait.time;
    const dispatch = firstWait.handledMs - firstWait.eventMs;
    if (pipelineDetail) writeSync(3, pipelineDetail + '\n');
    writeSync(3, 'DETAIL capture-wait ready=' + firstWait.readyState +
      ' ahead_ms=' + ms(ahead) + ' available_ms=' + ms(available) +
      ' dispatch_ms=' + ms(dispatch / 1000) +
      captureWaitTiming(firstWait, transitions, trace, playback.operations) + '\n');
  }
  assert.equal(
    playback.waits.filter((wait) => !wait.seeking).length,
    0,
    'buffered live playback must not starve at segment boundaries (clock corrections seek intentionally)',
  );
  if (delayLocalFragment) {
    assert.equal(await main.evaluate(() => globalThis.fragmentReads), 2,
      'one delayed local segment is recovered with exactly one additional read');
    console.log('Recovered one delayed local recording fragment before starvation');
  } else if (traceFragments) {
    assert.equal(await main.evaluate(() => globalThis.fragmentReads), 0,
      'ordinary capture must never arm the delayed file injection');
  }
  checkpoint('video-progress');
  assert.ok(
    playback.playedSeconds > (longPlayback ? 115 : 20),
    'the video advances while its window is hidden',
  );
  assert.equal(playback.error, undefined);
  const hiddenEnd = await suspendedPreview();
  assert.ok(hiddenEnd.chunks > hiddenStart.chunks && hiddenEnd.bytes > hiddenStart.bytes,
    'camera and microphone recording must progress without a controls preview');
  checkpoint('paused-coding');
  // Keep the live regression instance, then verify exact paused review timestamps.
  await timeline.evaluate(() =>
    window.electronAPI.timelineWindow.sendCommand({ type: 'request-sync' }),
  );
  await main
    .getByRole('button', { name: '一時停止', exact: true })
    .click({ force: true });
  await seek(3);
  await code.bringToFront();
  await code.keyboard.press('q');
  await button.locator('svg').waitFor();
  await seek(8);
  await button.click();
  await button.locator('svg').waitFor({ state: 'detached' });
  let document;
  let incompleteReads = 0;
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      document = JSON.parse(
        await fs.readFile(path.join(pkg, 'timeline.json'), 'utf8'),
      );
    } catch (error) {
      // The current application writes in place. Polling must wait for its
      // complete document; this does not establish atomic application saves.
      if (!(error instanceof SyntaxError) || attempt === 99) throw error;
      incompleteReads++;
      await delay(100);
      continue;
    }
    if (document.instances?.length === 2) break;
    await delay(100);
  }
  console.log(
    `Timeline save polling observed ${incompleteReads} incomplete JSON reads`,
  );
  assert.ok(
    document,
    'a complete Timeline document must be persisted within 10 seconds',
  );
  assert.equal(document.instances.length, 2);
  assert.equal(document.instances[1].startTime, 3);
  assert.equal(document.instances[1].endTime, 8);
  console.log(
    'Live Code Window persisted a cross-segment instance on the standard Timeline clock',
  );
  if (process.argv.includes('--mixed-clocks')) {
    assert.ok(!process.argv.includes('--native-recording-fields') && !process.argv.includes('--phase-clocks'));
    const {mixedClocks}=await import('./e2e-mixed-clocks.mjs');
    mixed=await mixedClocks({desktop:app,main,timeline,root,pkg,seek,code});
  }
  if(process.argv.includes('--phase-clocks')){
    await code.close();
    const {phaseClocks}=await import('./e2e-phase-events.mjs');
    phaseRows=await phaseClocks({desktop:app,main,timeline,root,pkg,seek});
  }
  if (process.argv.includes('--native-recording-fields')) {
    const { verifyCaptureNativeWindow } = await import('./e2e-capture-native-window.mjs');
    checkpoint('native-delayed-review');
    nativeInterval = await verifyCaptureNativeWindow({
      desktop: app, main, timeline, root, pkg,
    });
  }
  const current = await capture.evaluate(() =>
    window.electronAPI.liveCapture.getState(),
  );
  assert.ok(
    !JSON.stringify(current).includes('synthetic-password'),
    'credentials never enter capture snapshots',
  );
  checkpoint('disconnect');
  // Interrupt one source while the other continues, then restore it with a preserved gap.
  for (const [process, response] of feeds) {
    response.destroy();
    process.kill();
  }
  await waitForCapture(
    (state) => state?.inputs[1].phase === 'disconnected',
    25000,
  );
  await mixed?.lost();
  if (process.argv.includes('--capture-clock')) {
    checkpoint('native-clock-interrupted');
    const { verifyInterruptedClock } = await import('./e2e-capture-native-window.mjs');
    await verifyInterruptedClock(app, pkg);
  }
  await delay(1500);
  // Visibility may still describe an earlier show. Count the actual native
  // method call caused by this UI request before issuing a competing close.
  await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows().find((candidate) =>
      candidate.webContents.getURL().includes('#/live-capture'),
    );
    if (!window) throw new Error('Capture owner is missing');
    const show = window.show.bind(window);
    globalThis.e2eCaptureShows = 0;
    window.show = (...args) => {
      globalThis.e2eCaptureShows++;
      return show(...args);
    };
  });
  await timeline
    .getByRole('button', { name: '録画の操作', exact: true })
    .click();
  await expect
    .poll(() => app.evaluate(() => globalThis.e2eCaptureShows))
    .toBe(1);
  // The renderer click sends an async IPC. Observe the native show before closing,
  // otherwise a delayed open can arrive after close and make this check race.
  await expect
    .poll(() =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((window) =>
            window.webContents.getURL().includes('#/live-capture'),
          )
          ?.isVisible(),
      ),
    )
    .toBe(true);
  const restoredFrames = await restoredPreview();
  const countBeforeHide = (
    await capture.evaluate(() => window.electronAPI.liveCapture.getState())
  ).inputs[0].segmentCount;
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((window) => window.webContents.getURL().includes('#/live-capture'))
      ?.close(),
  );
  await suspendedPreview();
  await waitForCapture(
    (state) => state?.inputs[0].segmentCount > countBeforeHide,
  );
  assert.equal(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((window) =>
          window.webContents.getURL().includes('#/live-capture'),
        )
        ?.isVisible(),
    ),
    false,
  );
  await timeline
    .getByRole('button', { name: '録画の操作', exact: true })
    .click();
  const reopenedFrames = await restoredPreview();
  console.log('Hidden capture preview detached; original stream resumed twice:', {
    hiddenChunks: hiddenEnd.chunks - hiddenStart.chunks, restoredFrames, reopenedFrames,
  });
  await capture
    .getByRole('button', { name: '再接続', exact: true })
    .first()
    .click();
  checkpoint('reconnect');
  await waitForCapture(
    (state) =>
      state?.mediaAngles[1].clips.some((clip) =>
        clip.source.includes('take-1'),
      ),
    40000,
  );
  await timeline
    .getByRole('button', { name: 'ライブ位置', exact: true })
    .click();
  await timeline.waitForFunction(
    () => globalThis.captureClock?.currentTime > 10,
  );
  await mixed?.resumed();
  await capture
    .getByRole('button', { name: '停止して保存', exact: true })
    .click();
  await capture
    .getByText(
      '録画を保存しました。通常のパッケージとして再生・編集・書き出しできます。',
    )
    .waitFor({ timeout: 30000 });
  checkMixed = await mixed?.stopped();
  const configText = await fs.readFile(
    path.join(pkg, '.metadata/config.json'),
    'utf8',
  );
  assert.ok(
    !configText.includes('synthetic-password') &&
      !configText.includes('127.0.0.1'),
    'network addresses and credentials are never persisted',
  );
  const config = JSON.parse(configText);
  checkpoint('saved-tracks');
  assert.equal(config.liveCapture.phase, 'completed');
  assert.equal(config.angles.length, 2);
  for (const angle of config.angles) {
    assert.ok(angle.clips.length >= 5);
    for (const clip of angle.clips) {
      const media = JSON.parse(
        execFileSync(
          ffprobePath,
          [
            '-v',
            'error',
            '-show_format',
            '-show_streams',
            '-of',
            'json',
            path.join(pkg, clip.relativePath),
          ],
          { encoding: 'utf8' },
        ),
      );
      assert.ok(media.streams.some((stream) => stream.codec_name === 'h264'));
      assert.ok(media.streams.some((stream) => stream.codec_name === 'aac'));
      assert.ok(Number(media.format.duration) > 0);
    }
  }
  const clips = config.angles[1].clips;
  const resumed = clips.findIndex((clip) =>
    clip.relativePath.includes('take-1'),
  );
  assert.ok(resumed > 0);
  assert.ok(
    clips[resumed].timelineStartSeconds >
      clips[resumed - 1].timelineStartSeconds +
        clips[resumed - 1].durationSeconds +
        1,
    'reconnection preserves the missing period',
  );
  // Finished capture is the same portable document used by normal playback/export.
  const output = path.join(root, 'output');
  await fs.mkdir(output);
  checkpoint('export');
  const result = await main.evaluate(
    async ({ source, output }) =>
      window.electronAPI.exportClipsWithOverlay({
        progressId: 'live-export',
        sourcePath: source,
        outputDir: output,
        outputFileName: 'live-review',
        mode: 'single',
        exportMode: 'single',
        angleOption: 'single',
        clips: [
          { id: 'event', actionName: 'Live event', startTime: 3, endTime: 8 },
        ],
        overlay: {
          enabled: false,
          showActionName: false,
          showActionIndex: false,
          showLabels: false,
          showMemo: false,
        },
      }),
    { source: path.join(pkg, config.angles[0].clips[0].relativePath), output },
  );
  assert.equal(result.success, true, result.error);
  const exported = JSON.parse(
    execFileSync(
      ffprobePath,
      [
        '-v',
        'error',
        '-show_format',
        '-of',
        'json',
        path.join(output, 'live-review_angle1.mp4'),
      ],
      { encoding: 'utf8' },
    ),
  );
  assert.ok(
    Math.abs(Number(exported.format.duration) - 5) < 0.15,
    'coded interval exports across capture segments',
  );

  console.log(
    'Capture stop, source reconnection gap, playable H.264 segments and portable metadata passed',
  );
  // Separate a stalled screenshot/teardown from a failed reopen. Only
  // fixed phase names are emitted. No changes to waits or assertions.
  const afterSave = stage => console.log('Capture after export:', stage);
  afterSave('image');
  await capture.screenshot({
    path: path.join(artifacts, 'capture-completed.png'),
  });
  afterSave('resize');
  await (
    await app.browserWindow(capture)
  ).evaluate((window) => window.setSize(680, 520));
  afterSave('narrow-image');
  await capture.screenshot({
    path: path.join(artifacts, 'capture-narrow.png'),
  });
  checkpoint('reopen');
  afterSave('close');
  const first = app;
  // Once shutdown starts, neither the failure diagnostics nor the final
  // cleanup may issue a second request against this same process.
  app = undefined;
  capture = undefined;
  timeline = undefined;
  main = undefined;
  await quitCaptureFixture(first, path.join(root, 'capture-quit.log'));
  afterSave('restart');
  app = await electron.launch(
    getElectronLaunchOptions(path.join(root, 'profile'), [pkg]),
  );
  observeElectronErrors(app);
  app.context().setDefaultTimeout(15000);
  afterSave('first-window');
  main = await app.firstWindow();
  afterSave('video');
  await main.locator('#video_0 video').waitFor({ timeout: 30000 });
  afterSave('timeline');
  timeline = await findWindow('#/timeline');
  await timeline
    .getByTestId(`timeline-instance-${document.instances[0].id}`)
    .waitFor();
  afterSave('snapshot');
  assert.equal(
    await main.evaluate(() => window.electronAPI.liveCapture.getState()),
    null,
    'reopened capture is an ordinary saved package',
  );
  console.log(
    'Saved capture reopened with its coded interval and playable source',
  );
  await checkMixed?.();
  if(phaseRows){
    const saved=JSON.parse(await fs.readFile(path.join(pkg,'timeline.json'),'utf8'));
    const rows=saved.version===3?saved.timelines.find(t=>t.name===saved.active).document.instances:saved.instances;
    assert.equal(new Set(phaseRows.map(r=>r.id)).size,12);
    for(const event of phaseRows)assert.deepEqual(rows.find(r=>r.id===event.id),event);
    console.log('PASS cold capture phase events, 12 intervals, exact labels, times and IDs');
  }
  if (process.argv.includes('--native-recording-fields')) {
    checkpoint('native-cold-reopen');
    assert.ok(nativeInterval, 'missing delayed-live interval');
    const { verifyCaptureNativeWindow } = await import('./e2e-capture-native-window.mjs');
    await verifyCaptureNativeWindow({
      desktop: app, main, timeline, root, pkg, previous: nativeInterval,
    });
    console.log('Same native Code Window passed during capture and after cold reopen');
  }
  console.log('Live capture E2E passed');
} catch (error) {
  scenarioFailed = true;
  if (timeline) {
    console.error(
      'Timeline failure:',
      await timeline
        .locator('body')
        .innerText()
        .catch(() => 'closed'),
    );
    await timeline
      .screenshot({ path: path.join(artifacts, 'timeline-failure.png') })
      .catch(() => undefined);
  }
  if (main) {
    const details = main.getByRole('button', {
      name: '詳細を表示',
      exact: true,
    });
    if (await details.count()) await details.click().catch(() => {});
    console.error(
      'Synthetic package validation:',
      await main
        .evaluate(async (file) => {
          try {
            const result = await window.electronAPI.preparePackageForOpen(file);
            return { status: result.status, migrated: result.migrated };
          } catch (error) {
            return String(error);
          }
        }, pkg)
        .catch(() => 'closed'),
    );
    try {
      const savedConfig = JSON.parse(
        await fs.readFile(path.join(pkg, '.metadata/config.json'), 'utf8'),
      );
      console.error('Synthetic stored capture contract:', {
        packageFormatVersion: savedConfig.packageFormatVersion,
        angles: savedConfig.angles.map((angle) => ({
          clips: angle.clips.length,
          invalidDuration: angle.clips.filter(
            (clip) =>
              !Number.isFinite(clip.durationSeconds) ||
              clip.durationSeconds <= 0,
          ).length,
          duplicateIds:
            angle.clips.length -
            new Set(angle.clips.map((clip) => clip.id)).size,
        })),
      });
    } catch (error) {
      console.error(
        'Synthetic stored capture metadata unavailable:',
        String(error),
      );
    }
    console.error(
      'Package view:',
      await main
        .locator('body')
        .innerText()
        .catch(() => 'closed'),
    );
    console.error(
      'Package state:',
      await main
        .evaluate(async () => ({
          capture: (await window.electronAPI.liveCapture.getState())?.phase,
          videos: [...document.querySelectorAll('video')].map((video) => ({
            time: video.currentTime,
            source: video.currentSrc.split('/').pop(),
            ready: video.readyState,
          })),
          windows: location.hash,
        }))
        .catch(() => null),
    );
    await main
      .screenshot({ path: path.join(artifacts, 'package-failure.png') })
      .catch(() => undefined);
  }
  if (capture) {
    console.error(
      'Recorder stats:',
      await capture
        .evaluate(() => JSON.stringify(globalThis.readCaptureRecorderStats?.()))
        .catch(() => null),
    );
    const state = await capture
      .evaluate(() => window.electronAPI.liveCapture.getState())
      .catch(() => null);
    console.error(
      'Capture status:',
      state && {
        phase: state.phase,
        inputs: state.inputs,
        message: state.message,
      },
    );
    await capture
      .screenshot({ path: path.join(artifacts, 'capture-failure.png') })
      .catch(() => undefined);
    console.error(
      'Capture visible error:',
      await capture
        .getByRole('alert')
        .allTextContents()
        .catch(() => []),
    );
  }
  throw error;
} finally {
  if (capture)
    await capture
      .evaluate(async () => {
        const state = await window.electronAPI.liveCapture.getState();
        if (state) await window.electronAPI.liveCapture.stop(state.id);
      })
      .catch(() => undefined);
  let shutdownError;
  if (app) {
    try {
      await quitCaptureFixture(app, path.join(root, 'capture-final.log'));
    } catch (error) {
      shutdownError = error;
    }
  }
  for (const [process, response] of feeds) {
    response.destroy();
    process.kill();
  }
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  // Fixtures are deliberately synthetic; retain them only for a failed local run.
  if (!process.env.KEEP_E2E_ARTIFACTS)
    await fs.rm(root, { recursive: true, force: true });
  if (shutdownError && !scenarioFailed) throw shutdownError;
}
