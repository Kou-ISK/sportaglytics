// This report is public in the opt-in signed-upgrade diagnostic. Never copy a
// media identifier, path, stack, or exception text from the renderer.
export function describeCorrection(write) {
  const id = typeof write.video === 'string' ? write.video : '';
  const angle = id.startsWith('video_0_') ? 'primary'
    : id.startsWith('video_1_') ? 'secondary' : 'unknown';
  const ready = Number.isInteger(write.ready) && write.ready >= 0 && write.ready <= 4
    ? write.ready : 'unknown';
  const paused = write.paused === true ? 'yes' : write.paused === false ? 'no' : 'unknown';
  const delta = typeof write.next === 'number' && typeof write.before === 'number'
    ? write.next - write.before : NaN;
  const deltaMs = Number.isFinite(delta) && Math.abs(delta) <= 32
    ? Math.round(delta * 1000) : 'out-of-range';
  return `DETAIL audio-correction angle=${angle} ready=${ready} paused=${paused} delta_ms=${deltaMs}\n`;
}

// Only these built-in checkpoints can cross from the private scenario pipe to CI.
const audioCheckpoints = new Set([
  'inputs', 'fresh-launch', 'create-package', 'fresh-analysis', 'analysis-command',
  'analysis-notification', 'analysis-angle-placement', 'analysis-persistence',
  'analysis-offset', 'transport-state', 'transport-events', 'record-and-save',
  'cold-open', 'saved-placement', 'saved-codes', 'delay-setup', 'play-start',
  'running-analysis', 'reanalysis-offset', 'play-progress', 'global-seek',
  'correction-write', 'seek-attribution', 'cleanup',
]);

export function lastAudioCheckpoint(output) {
  for (const line of String(output ?? '').split(/\r?\n/).reverse()) {
    const match = /^(?:START|FAIL) audio-([a-z-]+)$/.exec(line);
    if (match && audioCheckpoints.has(match[1])) return match[1];
  }
  return null;
}

// Accept only the single measurement immediately preceding the failed check.
export function rejectedCorrectionDetail(output) {
  const lines = String(output ?? '').split(/\r?\n/);
  const end = lines.lastIndexOf('FAIL audio-correction-write');
  if (end < 2 || lines[end - 2] !== 'START audio-correction-write') return null;
  const line = lines[end - 1];
  const match = /^DETAIL audio-correction angle=(primary|secondary|unknown) ready=([0-4]|unknown) paused=(yes|no|unknown) delta_ms=(out-of-range|0|-?[1-9]\d{0,4})$/.exec(line);
  if (!match || (match[4] !== 'out-of-range' && Math.abs(Number(match[4])) > 32000)) return null;
  return line;
}

// A display-clock correction may move only a running, ready secondary forward.
// Apply the same bounds during startup and reanalysis.
export function normalCorrection({ video, before, next, paused, ready }) {
  return video.startsWith('video_1_') && paused === false && ready >= 2 &&
    Number.isFinite(before) && Number.isFinite(next) &&
    next - before >= 0.149 && next - before <= 0.30;
}

// The fixture has a measured 1.25 s offset. prepareLocalAngleStart advances a
// paused angle only while its play request is pending. Classify by write time,
// even when the browser delivers the corresponding event after playback starts.
export function startupPlacements(trace, scenario) {
  const accepted = new Set();
  if (scenario?.delaySecondary !== true || scenario.offset !== 1.25) return accepted;
  const running = trace.findIndex(e => e.kind === 'running');
  const play = trace.findIndex(e => e.kind === 'play' && e.video.startsWith('video_1_'));
  if (running < 0 || play < 0) return accepted;
  for (const write of trace.slice(0, Math.min(running, play))) {
    const p = write.pending;
    if (write.kind !== 'setter' || !p || write.video !== trace[play].video ||
        write.instance !== trace[play].instance || !(write.at <= trace[play].eventAt) ||
        !(write.at <= trace[running].at)) continue;
    const step = write.next - write.before;
    if (write.paused === true && write.ready >= 3 && p.primaryReady >= 3 &&
        p.primaryPlaying === true && p.secondaryStable === true && p.samePair === true &&
        p.buffered === true && Number.isFinite(write.next) && Number.isFinite(write.before) &&
        Number.isFinite(p.primaryTime) && step >= 0.05 && step <= 0.30 &&
        Math.abs(write.next - (p.primaryTime + scenario.offset)) <= 0.002) {
      accepted.add(write);
    }
  }
  return accepted;
}

// Event dispatch can lag behind a new write. Require a preceding setter in
// trace order AND by event creation time. Never match a remounted video by ID
// or recycle an earlier write once the decoder has reported seeking.
export function firstUnattributedSeek(trace, scenario) {
  const placements = startupPlacements(trace, scenario);
  const pending = new Map();
  for (const [index, event] of trace.entries()) {
    if (event.kind === 'setter') pending.set(event.instance, event);
    if (event.kind !== 'seeking') continue;
    const write = pending.get(event.instance);
    if (!Number.isInteger(event.instance) || !write || write.video !== event.video ||
        (!normalCorrection(write) && !placements.has(write)) ||
        !(write.at <= event.eventAt && event.eventAt <= event.at) ||
        !(Math.abs(write.next - event.time) < 0.01)) return index;
    pending.delete(event.instance);
  }
  return -1;
}
