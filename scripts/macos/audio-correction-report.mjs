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
