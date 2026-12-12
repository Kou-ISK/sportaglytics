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
