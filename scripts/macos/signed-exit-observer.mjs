import { execFile } from 'node:child_process';

// Only observe the child launched by the harness. No command line, profiles,
// file names, debugger addresses, process IDs or arbitrary output in the log.
function sample(pid, record) {
  if (!Number.isSafeInteger(pid) || pid < 1) return;
  execFile(
    '/bin/ps',
    ['-p', String(pid), '-o', 'stat=', '-o', 'time='],
    { encoding: 'utf8', timeout: 600, maxBuffer: 512 },
    (error, stdout) => record(error ? '' : stdout.trim()),
  );
}

export function quitSample(value) {
  if (typeof value !== 'string' || value.length > 40) return 'unknown';
  const match =
    /^([A-Z])[A-Za-z0-9+<>-]*\s+(\d{1,3}(?::\d{2}){1,2}(?:\.\d{1,3})?)$/.exec(
      value,
    );
  const state =
    match &&
    {
      R: 'running',
      S: 'sleeping',
      I: 'idle',
      U: 'blocked',
      D: 'blocked',
      T: 'stopped',
      Z: 'zombie',
    }[match[1]];
  return state ? state + ' cpu=' + match[2] : 'unknown';
}

export function watchExit(application, mark, read = sample) {
  const child = application.process();
  const start = performance.now();
  let active = true;
  let transport = false;
  let debugWait = false;
  let tail = '';
  const noteClose = () => {
    transport = true;
  };
  const marker = 'Waiting for the debugger to disconnect...';
  const onData = (chunk) => {
    const line = tail + chunk.toString();
    if (line.includes(marker)) debugWait = true;
    tail = line.slice(1 - marker.length);
  };
  child.stderr?.on('data', onData);
  application.once('close', noteClose);
  const report = (phase, value) => {
    if (!active) return;
    const stage =
      child.exitCode != null || child.signalCode != null
        ? 'exited'
        : quitSample(value);
    mark(
      'CLOCK signed-boundary ' +
        phase +
        ' process=' +
        stage +
        ' closed=' +
        Number(transport) +
        ' debuggerWaitSeen=' +
        Number(debugWait) +
        ' ms=' +
        Math.round(performance.now() - start),
    );
  };
  const timers = [1800, 3800].map((ms) =>
    setTimeout(() => {
      if (child.exitCode != null || child.signalCode != null)
        report('sample', '');
      else read(child.pid, (value) => report('sample', value));
    }, ms),
  );
  return {
    closed: () => transport,
    accepted() {
      report('ack', '');
    },
    stop() {
      timers.forEach(clearTimeout);
      application.off('close', noteClose);
      child.stderr?.off('data', onData);
      report('end', '');
      active = false;
    },
  };
}
