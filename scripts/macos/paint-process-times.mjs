// Playwright evaluates this observer only in the disposable test process.
// Never return command lines, process IDs, paths, streams or exception text.
export function observePaintProcesses() {
  const channel = process.getBuiltinModule('node:diagnostics_channel').channel('child_process');
  const counts = { ffmpeg: 0, ffprobe: 0 };
  const sample = { start: 0, run: 0, total: 0 };
  const track = ({ process: child }) => {
    const before = performance.now();
    child.once('spawn', () => {
      const name = String(child.spawnfile).split(/[\\/]/).at(-1);
      if (name !== 'ffmpeg' && name !== 'ffprobe') return;
      const started = performance.now();
      counts[name]++;
      sample.start = Math.max(sample.start, started - before);
      child.once('close', () => {
        const elapsed = performance.now() - started;
        sample.run = Math.max(sample.run, elapsed);
        sample.total += elapsed;
      });
    });
  };
  channel.subscribe(track);
  return () => {
    channel.unsubscribe(track);
    return [counts.ffmpeg, counts.ffprobe, sample.start, sample.run, sample.total].map(Math.round);
  };
}

export function paintDetail(output) {
  return String(output ?? '').split(/\r?\n/).find(line =>
    /^MEDIA ffmpeg=\d{1,3} ffprobe=\d{1,3} max_spawn_ms=\d{1,6} max_run_ms=\d{1,6} sum_run_ms=\d{1,7}$/.test(line));
}

// An unavailable observer must not hang the real gate.
export async function boundedObservation(read) {
  let timer;
  try {
    return await Promise.race([
      read().catch(() => null),
      new Promise(resolve => { timer = setTimeout(resolve, 1000, null); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
