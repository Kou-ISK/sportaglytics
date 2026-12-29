// Numeric evidence only. Never serialize a PerformanceEntry (it contains
// URLs), Chromium diagnostics, the DOM, a user directory, or an exception.
const ms = (n) =>
  Number.isFinite(n) && n >= 0 && n < 999999 ? Math.round(n) : 'na';

export function requestSummary(requests) {
  if (!Array.isArray(requests) || requests.length >= 100)
    return 'requests=unknown';
  let done = 0,
    pending = 0,
    failed = 0;
  for (const request of requests) {
    if (!['script', 'stylesheet'].includes(request.resourceType())) continue;
    if (request.failure()) failed++;
    else if (request.timing().responseEnd >= 0) done++;
    else pending++;
  }
  // Requests predating page creation might not have been captured.
  return (
    'observed=' +
    (done + pending + failed) +
    ' finished=' +
    done +
    ' pending=' +
    pending +
    ' failed=' +
    failed
  );
}

// Executed in the existing renderer, including the normal, fast launches.
// This is read-only and cannot launch the tutorial or complete its gate.
export function readTiming(source = performance) {
  const nav = source.getEntriesByType('navigation')[0];
  if (!nav) return;
  const assets = source
    .getEntriesByType('resource')
    .filter((r) => r.initiatorType === 'script' || r.initiatorType === 'link');
  // Keep the original aggregate (including icons), but separate actual
  // JS and CSS from other links. File URLs never leave this renderer.
  function lastOf(extension) {
    const entries = assets.filter((entry) => {
      try {
        const url = new URL(entry.name);
        return url.protocol === 'file:' && url.pathname.endsWith(extension);
      } catch {
        return false;
      }
    });
    if (!entries.length) return;
    const last = entries.reduce((a, b) =>
      a.responseEnd >= b.responseEnd ? a : b,
    );
    return {
      count: entries.length,
      start: last.startTime,
      // Resource Timing hides responseStart for some file resources.
      first: last.responseStart > 0 ? last.responseStart : undefined,
      end: last.responseEnd,
    };
  }
  return {
    entry: source.getEntriesByName('sportag.renderer.entry', 'mark')[0]
      ?.startTime,
    scheduled: source.getEntriesByName('sportag.renderer.scheduled', 'mark')[0]
      ?.startTime,
    api: assets.filter(
      (item) => item.name === 'https://www.youtube.com/iframe_api',
    ).length,
    js: lastOf('.js'),
    css: lastOf('.css'),
    response: nav.responseEnd,
    interactive: nav.domInteractive,
    dom: nav.domContentLoadedEventStart,
    count: assets.length,
    last: assets.reduce((last, r) => Math.max(last, r.responseEnd), 0),
  };
}

export function timingSummary(result) {
  if (!result) return 'timing=unavailable';
  const asset = (kind, sample) => {
    if (!sample) return '';
    return (
      ` ${kind}Count=${ms(sample.count)} ${kind}StartMs=${ms(sample.start)}` +
      ` ${kind}FirstMs=${ms(sample.first)} ${kind}EndMs=${ms(sample.end)}`
    );
  };
  return (
    'documentMs=' +
    ms(result.response) +
    ' interactiveMs=' +
    ms(result.interactive) +
    ' assets=' +
    ms(result.count) +
    ' lastAssetMs=' +
    ms(result.last) +
    ' domStartMs=' +
    ms(result.dom) +
    (result.api === undefined
      ? ''
      : ` entryMs=${ms(result.entry)} scheduledMs=${ms(result.scheduled)} iframeApis=${ms(result.api)}`) +
    asset('js', result.js) +
    asset('css', result.css)
  );
}

export function watchRequests(page, mark, schedule = setTimeout) {
  let closed = false;
  let busy = false;
  async function inspect(at) {
    if (closed || busy) return;
    busy = true;
    let value;
    try {
      value = requestSummary(await page.requests());
    } catch {
      value = 'requests=unknown';
    } finally {
      busy = false;
    }
    if (!closed) mark('CLOCK signed-network at=' + at + ' ' + value);
  }
  const timers = [5000, 11000].map((at) =>
    schedule(() => void inspect(at), at),
  );
  return () => {
    closed = true;
    timers.forEach((t) => clearTimeout(t));
  };
}

// The result has already been fixed. A late renderer response here can
// explain a failure but can never turn it into a pass or repeat an action.
async function recordTiming(page, mark, failed, readMain) {
  let timer;
  const unavailable = 'timing=unavailable';
  let detail;
  let initial;
  try {
    // Same bounded interval for both probes. An unresponsive Main must
    // not hide timings returned independently by the renderer or vice versa.
    const end = new Promise((resolve) => {
      timer = setTimeout(
        () => resolve('timing=no-response'),
        failed ? 4000 : 500,
      );
    });
    const guarded = (fn) =>
      Promise.race([
        end,
        Promise.resolve()
          .then(fn)
          .catch(() => unavailable),
      ]);
    [detail, initial] = await Promise.all([
      guarded(async () => timingSummary(await page.evaluate(readTiming))),
      guarded(readMain ?? (() => undefined)),
    ]);
    if (initial) mark('CLOCK signed-load ' + initial);
  } catch {
    detail = unavailable;
  } finally {
    clearTimeout(timer);
  }
  mark(
    'CLOCK signed-navigation after=' +
      (failed ? 'failure ' : 'success ') +
      detail,
  );
}

export async function runControl({
  first,
  finish,
  mark,
  close,
  verifyImage,
  observe,
  readMain,
  timeoutClass,
  lastBatch,
}) {
  const initial = first.url();
  let atLauncher = false;
  let dom = false;
  let unsafe = false;
  let failure;
  // Keep independent guards through failure evidence collection. The
  // normal first-run event listeners are removed at their original deadline.
  const invalidate = () => {
    unsafe = true;
  };
  const navigation = (frame) => {
    if (frame === first.mainFrame()) invalidate();
  };
  const guards = {
    crash: invalidate,
    close: invalidate,
    pageerror: invalidate,
    requestfailed: (request) => {
      if (request.resourceType() === 'script') invalidate();
    },
    framenavigated: navigation,
  };
  const stop = observe?.();
  const start = performance.now();
  try {
    await finish(first, (phase) => {
      if (phase === 'launcher-existing') atLauncher = true;
      if (phase === 'launcher-dom') {
        dom = true;
        stop?.();
      }
      if (
        [
          'launcher-commit',
          'launcher-crash',
          'launcher-closed',
          'launcher-js-error',
          'launcher-script-failed',
        ].includes(phase)
      )
        unsafe = true;
      mark(
        'CLOCK signed-control ' +
          phase +
          ' ms=' +
          Math.round(performance.now() - start),
      );
    });
  } catch (error) {
    mark('FAIL signed-app-launch');
    // No fallback for a changed page, transport failure, crash, action
    // failure or an unverified window. Never reattempt the failed control.
    if (
      !observe ||
      !lastBatch ||
      !atLauncher ||
      dom ||
      unsafe ||
      !(error instanceof timeoutClass) ||
      first.isClosed() ||
      first.url() !== initial
    )
      throw error;
    for (const [name, guard] of Object.entries(guards)) first.on(name, guard);
    failure = error;
    mark('FAIL signed-control dom-deadline');
  } finally {
    stop?.();
  }
  try {
    if (observe) await recordTiming(first, mark, Boolean(failure), readMain);
    if (failure && (unsafe || first.isClosed() || first.url() !== initial))
      throw failure;
  } finally {
    if (failure)
      for (const [name, guard] of Object.entries(guards))
        first.off(name, guard);
  }
  const mapped = await close();
  if (failure) {
    if (mapped !== 0) throw failure;
    await verifyImage();
    // Keep a mandatory failure alongside the observations from the
    // independent remaining scenarios, even if all five subsequently pass.
    return ['signed-app-launch'];
  }
  mark('PASS signed-app-launch');
  return [];
}
