// Read from Electron Main, independently of the page event loop. Only use
// this on the isolated single-window cold control. Never navigate, refocus,
// change a timeout, inspect a document or send a synthetic preload message.
export function readLauncherMain({ app, BrowserWindow, ipcMain }, pageURL) {
  const windows = BrowserWindow.getAllWindows();
  if (windows.length !== 1) return { single: false };
  const win = windows[0];
  if (win.isDestroyed() || win.webContents.isDestroyed())
    return { single: false };
  const contents = win.webContents;
  const renderer = app
    .getAppMetrics()
    .find((metric) => metric.pid === contents.getOSProcessId());
  // Main removes this one listener on its own sender's preload:ready or
  // on close. Its absence alone cannot prove that a page is interactive.
  return {
    single: true,
    // The identifiers are compared in memory and never formatted as output.
    initial: win[Symbol.for('sportaglytics.initialDocument')],
    windowId: win.id,
    contentsId: contents.id,
    processId: contents.getOSProcessId(),
    sameUrl: pageURL ? pageURL === contents.getURL() : undefined,
    frameLoading: contents.isLoadingMainFrame(),
    crashed: contents.isCrashed(),
    listeners: ipcMain.listenerCount('preload:ready'),
    cpuSeconds: renderer?.cpu.cumulativeCPUUsage,
    workingKiB: renderer?.memory.workingSetSize,
  };
}

function measure(value, factor = 1) {
  if (!Number.isFinite(value) || value < 0 || value * factor > 999999)
    return 'na';
  return String(Math.round(value * factor));
}

const unchanged = (a, b) =>
  Number.isSafeInteger(a) && a > 0 && Number.isSafeInteger(b) && b > 0
    ? flag(a === b)
    : 'na';
const flag = (value) =>
  value === true ? 'yes' : value === false ? 'no' : 'na';

// No exception strings, process identifiers, paths, arguments or page data.
export function documentSummary(sample) {
  const trace = sample?.single && sample.initial;
  if (!trace) return 'initial=unavailable';
  return ['start','commit','bridge','dom','loaded','rejected','preloadError','gone']
    .map(name => name + 'Ms=' + measure(trace[name])).join(' ');
}

export function summary(sample) {
  if (sample?.single !== true) return 'window=unconfirmed';
  return (
    'window=single urlMatch=' +
    flag(sample.sameUrl) +
    ' loading=' +
    flag(sample.frameLoading) +
    ' crashed=' +
    flag(sample.crashed) +
    ' preloadListeners=' +
    measure(sample.listeners) +
    ' cpuMs=' +
    measure(sample.cpuSeconds, 1000) +
    ' rssMiB=' +
    measure(sample.workingKiB, 1 / 1024)
  );
}

// Samples must not participate in the pass/fail path. If an IPC response
// never arrives, do not queue another request or wait for it in cleanup.
export function observeLauncher(
  application,
  mark,
  schedule = setTimeout,
  page,
) {
  let done = false;
  let busy = false;
  let prior;
  const started = performance.now();
  const record = (value) => {
    if (!done)
      mark(
        'CLOCK signed-main ' +
          value +
          ' ms=' +
          measure(performance.now() - started),
      );
  };
  function sample() {
    if (done) return;
    if (busy) return record('pending');
    busy = true;
    record('request');
    void (async () => {
      try {
        const value = await application.evaluate(readLauncherMain, page?.url());
        if (value?.single && prior?.single) {
          record(
            'sameWindow=' +
              unchanged(value.windowId, prior.windowId) +
              ' sameContents=' +
              unchanged(value.contentsId, prior.contentsId) +
              ' sameRenderer=' +
              unchanged(value.processId, prior.processId),
          );
        }
        prior = value;
        record(summary(value));
        if (value?.initial) record(documentSummary(value));
      } catch {
        record('unavailable');
      } finally {
        busy = false;
      }
    })();
  }
  const timers = [5000, 11000].map((ms) => schedule(sample, ms));
  return () => {
    done = true;
    for (const timer of timers) clearTimeout(timer);
  };
}
