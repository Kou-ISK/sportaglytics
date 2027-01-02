import { monitoredMedia } from './macos/media-scenario.mjs';
import { paintDetail } from './macos/paint-process-times.mjs';
import { documentTimings, lastDocumentStep } from './e2e-document-lifecycle.mjs';
import { findPlaylistCheckpoint } from './macos/find-playlist-checkpoint.mjs';
import { isCapturePipelineDetail } from './macos/capture-wait-report.mjs';
import { scrumCheckpoint } from './macos/scrum-report-checkpoint.mjs';
import { spawnSync } from 'node:child_process';
import { writeSync } from 'node:fs';
import { lastAudioCheckpoint, rejectedCorrectionDetail } from './macos/audio-correction-report.mjs';

// Only forward fixed checkpoints and bounded correction measurements. Device labels, media paths and exception
// text must remain in the disposable runner's private log.
const captureStages = new Set([
  'fixtures', 'launch', 'window', 'recorded-segments',
  'timeline', 'paused-seek', 'code-window', 'live-position',
  'decoder-ready', 'record-start', 'playback', 'record-end',
  'read-playback', 'clock', 'source', 'nonseek-waiting',
  'video-progress', 'paused-coding', 'disconnect', 'reconnect',
  'saved-tracks', 'export', 'reopen',
]);
function lastCaptureCheckpoint(output) {
  for (const line of String(output ?? '').split(/\r?\n/).reverse()) {
    const match = /^START capture-([a-z-]+)$/.exec(line);
    if (match && captureStages.has(match[1])) return match[1];
  }
  return null;
}

// The long-GOP case catches its own errors before closing the app. Keep the
// original failure even when cleanup later fails or prints its own status.
export function reverseFailure(output) {
  const lines = String(output ?? '').split(/\r?\n/).filter(line =>
    /^(?:fixture|launch|first-window|timeline-ready|ruler-(?:seek|reverse|release)-[01]|timeline-(?:seek|play|fast|fast-release|reverse|reverse-release|resume|stop)-[01]|playlist-(?:fixture|menu|window|video|slider-ready|(?:slider-click|slider-seek|reverse)-[012]|close)|timeline-return|timeline-missing-image|app-close|low-rate-(?:16|4|6)|failure-close|cleanup|drain) (?:START|ASSERT|TIMEOUT|FAIL) ms=\d{1,6}$/.test(line));
  return lines.find(line => !line.includes(' START ')) ?? lines.at(-1);
}

export function reverseSnapshot(output) {
  return String(output ?? '').split(/\r?\n/).find(line =>
    /^AFTER ready=[0-4] seeking=[01] paused=[01] time_ms=(?:unknown|\d{1,6}) shown_ms=(?:unknown|\d{1,6}) seeks=(?:unknown|\d{1,6}) frames=\d{1,6}$/.test(line));
}

// Every scenario still gets its own child process and synthetic profile.
// No command-line or environment filter can remove scenarios from a suite.
export async function runScenarios(scenarios, { project, reportPhases, sourcePhases = false, afterFailure }) {
  const phaseLabel = sourcePhases ? 'source-scenario' : 'scenario';
  const mark = (phase, scenario) => {
    if (reportPhases) writeSync(3, `${phase} ${phaseLabel} ${scenario}\n`);
  };

  // Each scenario owns a temporary profile/package and closes its Electron process.
  // Collect failures so one platform-specific regression cannot hide later scenarios.
  const failed = [];
  for (const scenario of scenarios) {
    mark('START', scenario);
    console.log(`Running Electron E2E: ${scenario}`);
    const [script, ...args] = scenario.split(' ');
    const observeDocument = reportPhases &&
      ['package-reopen', 'playlist-references-angles', 'paint-export', 'angle-sync-multi', 'angle-sync-gaps'].includes(scenario);
    if (observeDocument) args.push('--report-document-phases');
    const geometry = reportPhases && scenario === 'export-text-geometry';
    if (geometry) args.push('--report-geometry');
    const observeExit = reportPhases && scenario === 'tactical-board';
    if (observeExit) args.push('--report-exit-phase');
    const observeReverse = reportPhases && scenario === 'held-reverse --long-gop';
    if (observeReverse) args.push('--report-reverse-phases');
    const observeReview = reportPhases && scenario === 'ux-review';
    if (observeReview) args.push('--report-scrum-phases', '--report-find-phases');
    const observeClose = reportPhases && scenario === 'timeline-close';
    if (observeClose) args.push('--report-close-phases');
    const observeGaps = reportPhases && scenario === 'capture-gaps';
    if (observeGaps) args.push('--report-gap-phases');
    const observeAudio = reportPhases && scenario === 'new-package-audio-sync';
    const observeCapture = reportPhases && scenario === 'live-capture';
    if (observeCapture) args.push('--report-capture-phases');
    if (observeAudio) args.push('--report-upgrade-audio-phases');
    const diagnostic = reportPhases
      ? ['--import', new URL('./macos/scenario-failure-line.mjs', import.meta.url).href]
      : [];
    const tracked = reportPhases && ['ux-review', 'legacy-external', 'live-capture', 'capture-reopen', 'label-mode-removal'].includes(scenario);
    if (tracked) args.push('--report-media-steps');
    const started = performance.now();
    const run = tracked ? monitoredMedia : spawnSync;
    const result = await run(
      process.execPath,
      [...diagnostic, `scripts/e2e-${script}.mjs`, ...args],
      {
        stdio: reportPhases
          ? ['inherit', 'inherit', 'inherit', tracked || geometry || observeDocument || observeExit || observeReverse || observeReview || observeClose || observeAudio || observeCapture || observeGaps ? 'pipe' : 'ignore', 'pipe']
          : 'inherit',
        cwd: project,
        env: process.env,
      },
      (step) => writeSync(3, 'STEP ' + phaseLabel + ' ' + script + ' ' + step +
        ' elapsed_ms=' + Math.round(performance.now() - started) + '\n'),
    );
    if (observeExit) {
      const phase=String(result.output?.[3] ?? '').trim();
      if (/^CLOCK signed-exit (?:pending|clean|abnormal) request=(?:pending|done|failed) ms=(?:na|[0-9]{1,6})$/.test(phase))
        writeSync(3, 'DETAIL ' + phaseLabel + ' tactical-board ' + phase + '\n');
    }
    if (observeDocument) {
      const media = script === 'paint-export' && paintDetail(result.output?.[3]);
      if (media) writeSync(3, `DETAIL ${phaseLabel} paint-export ${media}\n`);
      for (const timing of documentTimings(result.output?.[3]))
        writeSync(3, 'DETAIL ' + phaseLabel + ' ' + script + ' ' + timing + '\n');
    }
    if (result.error || result.status !== 0) {
      const line = String(result.output?.[4] ?? '');
      const frame = /^([1-9]\d{0,3})(?::([a-z-]{1,32}):([1-9]\d{0,3})(?::([1-9]\d{0,3}))?)?$/.exec(line);
      const allowed = {
        'link-editing': 'label-mode-removal',
        'native-instance-counts': 'label-mode-removal',
        'report-packages': 'label-mode-removal',
        'report-playlist': 'label-mode-removal',
        'report-return': 'label-mode-removal',
        'report-authoring': 'label-mode-removal',
        'report-metrics': 'label-mode-removal',
        'filtered-report': 'label-mode-removal',
        'playlist-sorter': 'export-menu',
        'organizer-rows': 'export-menu',
        'fractional-clip-export': 'export-menu',
        'front-timeline-matrix': 'ux-review',
        'open-file-once': 'ux-review',
        'playback-interactions': 'multi-clip-playback',
      };
      if (geometry) {
        const step = String(result.output?.[3] ?? '').trim().split(/\r?\n/).at(-1);
        if (/^(fixture|rotation|launch|render|probe|movie|preview|pixels|close|cleanup)$/.test(step))
          writeSync(3, `LAST ${phaseLabel} export-text-geometry stage=${step}\n`);
      }
      if (reportPhases && frame && (!frame[2] || (Object.hasOwn(allowed, frame[2]) && allowed[frame[2]] === script))) {
        writeSync(3, `LAST ${phaseLabel} ${script} line=${frame[1]}\n`);
        if (frame[3]) writeSync(3, `LAST ${phaseLabel} ${frame[2]} line=${frame[3]}\n`);
        if (frame[4]) writeSync(3, `LAST ${phaseLabel} ${frame[2]}-caller line=${frame[4]}\n`);
      }
      const reverse = observeReverse && reverseFailure(result.output?.[3]);
      if (reverse) writeSync(3, `LAST ${phaseLabel} held-reverse ${reverse}\n`);
      const after = reverse && reverseSnapshot(result.output[3]);
      if (after) writeSync(3, `DETAIL ${phaseLabel} held-reverse ${after}\n`);
      const documentStep = observeDocument && lastDocumentStep(result.output?.[3]);
      if (documentStep) writeSync(3, `LAST ${phaseLabel} ${script} ${documentStep}\n`);
      const handoff = observeReview && findPlaylistCheckpoint(result.output?.[3]);
      if (handoff) writeSync(3, `LAST ${phaseLabel} ${handoff}\n`);
      const scrum = observeReview && scrumCheckpoint(result.output?.[3]);
      if (scrum) writeSync(3, `LAST ${phaseLabel} ${scrum}\n`);
      if (observeClose) {
        const stages = String(result.output?.[3] ?? '').split(/\r?\n/).filter(line =>
          /^(START|TIMEOUT) close-(fixtures|launcher|launch|open|request|quit|reopen|queued|failure|multi|playlist|playlist-loaded|failure-cleanup)$/.test(line));
        for (const stage of stages.slice(-3))
          writeSync(3, 'LAST ' + phaseLabel + ' ' + stage + '\n');
      }
      if (observeGaps) {
        const phase = String(result.output?.[3] ?? '').split(/\r?\n/).reverse().find(line =>
          /^START gap-(natural|drift|short-audio|explicit-gap) (open|initial-seek|paused-gap|play|drift|resume|end|bounds|loop|close)$/.test(line));
        if (phase) writeSync(3, `LAST ${phaseLabel} ${phase.slice(6)}\n`);
      }
      const audioPhase = observeAudio && lastAudioCheckpoint(result.output?.[3]);
      if (audioPhase) writeSync(3, `LAST ${phaseLabel} audio-${audioPhase}\n`);
      if (audioPhase === 'correction-write') {
        const detail = rejectedCorrectionDetail(result.output[3]);
        if (detail) writeSync(3, detail + '\n');
      }
      const capturePhase = observeCapture && lastCaptureCheckpoint(result.output?.[3]);
      if (capturePhase) writeSync(3, `LAST ${phaseLabel} capture-${capturePhase}\n`);
      if (capturePhase === 'nonseek-waiting') {
        const lines = String(result.output[3]).trimEnd().split(/\r?\n/);
        const detail = lines.at(-1);
        const pipeline = lines.at(-3) === 'START capture-nonseek-waiting' &&
          isCapturePipelineDetail(lines.at(-2));
        if ((pipeline || lines.at(-2) === 'START capture-nonseek-waiting') &&
            /^DETAIL capture-wait ready=[0-4] ahead_ms=(?:unknown|\d{1,5}) available_ms=(?:unknown|-?\d{1,5}) dispatch_ms=(?:unknown|-?\d{1,5}) operation=(?:arm|start|hidden|stop|show|unknown) since_ms=(?:unknown|\d{1,5}) seek_start_age_ms=(?:unknown|\d{1,5}) seek_end_age_ms=(?:unknown|\d{1,5}) playing_after_ms=(?:unknown|\d{1,5}) sample_age_ms=(?:unknown|\d{1,5}) sample_ahead_ms=(?:unknown|\d{1,5})$/.test(detail)) {
          writeSync(3, detail + '\n');
          if (pipeline) writeSync(3, lines.at(-2) + '\n');
        }
      }
      mark('FAIL', scenario);
      failed.push(scenario);
      if (tracked) afterFailure?.();
      console.error(
        `Electron E2E failed: ${scenario} (${result.error?.code ?? result.signal ?? result.status})`,
      );
    } else {
      mark('PASS', scenario);
    }
  }
  return failed;
}
