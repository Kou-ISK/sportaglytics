// Playwright serializes these functions into the synthetic renderer. Keep the
// object URL and the source in that renderer and restore the hook on arming.
export function trackCaptureSource() {
  const create = URL.createObjectURL;
  const sources = new Map();
  URL.createObjectURL = function (object) {
    const url = create.call(this, object);
    if (object instanceof MediaSource && sources.size < 16) sources.set(url, object);
    return url;
  };
  globalThis.takeCaptureSource = (url) => {
    URL.createObjectURL = create;
    delete globalThis.takeCaptureSource;
    return sources.get(url);
  };
}

export function traceCaptureFragments(delayOne) {
  const video = globalThis.initialCaptureVideo;
  const source = globalThis.takeCaptureSource(video.currentSrc);
  if (source?.sourceBuffers.length !== 1)
    throw new Error('Cannot identify primary live SourceBuffer');
  const buffer = source.sourceBuffers[0];
  const reads = [];
  const mse = [];
  const frames = [];
  const tasks = [];
  let observer;
  const rememberTasks = (entries) => {
    for (const entry of entries) {
      if (tasks.length < 512) tasks.push({ at: entry.startTime, duration: entry.duration });
    }
  };
  if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
    observer = new PerformanceObserver(list => rememberTasks(list.getEntries()));
    observer.observe({ type: 'longtask' });
  }
  const now = () => performance.now();
  // 25 seconds of synthetic 30 fps video with headroom. Do not infer
  // decoder stalls from missing callbacks when the window is hidden.
  let callback;
  const observe = (_, metadata) => {
    if (frames.length >= 2048) return;
    frames.push({
      at: metadata.presentationTime,
      callbackMs: now(),
      media: metadata.mediaTime,
      count: metadata.presentedFrames,
    });
    callback = video.requestVideoFrameCallback(observe);
  };
  callback = video.requestVideoFrameCallback(observe);
  const append = buffer.appendBuffer;
  const sample = (phase, at) => {
    if (mse.length >= 128) return;
    const ranges = buffer.buffered;
    const time = video.currentTime;
    let end = null;
    for (let i = 0; i < ranges.length; i++) {
      if (ranges.start(i) <= time && time < ranges.end(i)) end = ranges.end(i);
    }
    mse.push({ phase, at, handledMs: now(), time, end, offset: buffer.timestampOffset });
  };
  buffer.appendBuffer = function (data) {
    sample('append', now());
    const result = append.call(this, data);
    buffer.addEventListener('updateend', (event) => sample('updateend', event.timeStamp),
      { once: true });
    return result;
  };

  const original = window.fetch;
  let selected;
  globalThis.fragmentReads = 0;
  const observedFetch = async (...args) => {
    const url = String(args[0]);
    const primary = globalThis.captureSnapshot?.inputs[0]?.id;
    const match = /^file:.*\/segment-(\d{6})\.mp4$/.exec(url);
    if (!primary || !match || !url.includes('/media/' + encodeURIComponent(primary) + '/'))
      return original(...args);
    if (delayOne === true) selected ??= url;
    const attempt = url === selected ? ++globalThis.fragmentReads : 0;
    const record = { segment: Number(match[1]), attempt, at: now() };
    if (reads.length < 64) reads.push(record);
    try {
      const response = await original(...args);
      record.headers = now();
      if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, 5600));
      record.delivered = now();
      // readCaptureFragment consumes the stream, not response.arrayBuffer().
      // Observe EOF without teeing, draining or replacing the reader promise.
      const stream = response.body;
      if (stream) {
        const get = stream.getReader;
        stream.getReader = function (...options) {
          const reader = get.apply(this, options);
          const read = reader.read;
          reader.read = function (...params) {
            const pending = read.apply(this, params);
            pending.then(({ done }) => {
              if (done) record.eof = now();
            }, () => { record.failed = now(); });
            return pending;
          };
          return reader;
        };
      }
      return response;
    } catch (error) {
      record.failed = now();
      throw error;
    }
  };
  globalThis.armFragmentObservation = () => {
    window.fetch = observedFetch;
    delete globalThis.armFragmentObservation;
  };
  globalThis.finishCaptureFragments = () => {
    window.fetch = original;
    delete buffer.appendBuffer;
    video.cancelVideoFrameCallback(callback);
    delete globalThis.finishCaptureFragments;
    // Include entries already queued when the normal observation ends.
    if (observer) rememberTasks(observer.takeRecords());
    observer?.disconnect();
    return { reads, mse, frames, tasks, taskObserver: Boolean(observer) };
  };
}

// Wall times are DOMHighResTimeStamp (ms); media positions are seconds.
// Correlation only: EOF order alone cannot identify the bytes selected by a race.
export function fragmentEvidence({ reads, mse, frames }, wait) {
  const number = (v) => Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null;
  const pick = (obj, fields) => Object.fromEntries(fields.map(k => [k, number(obj[k])]));
  const delayed = reads.filter(r => r.attempt > 0).slice(0, 3);
  const eof = delayed.map(r => r.eof).filter(Number.isFinite);
  const firstEnd = eof.length ? Math.min(...eof) : reads.find(r => Number.isFinite(r.eof))?.eof;
  const nextAppend = mse.find(e => e.phase === 'append' && e.at >= firstEnd);
  const update = mse.find(e => e.phase === 'updateend' && e.at >= nextAppend?.at);
  const at = wait?.eventMs ?? update?.at ?? delayed[0]?.at;
  const around = (events, count) => [
    ...events.filter(e => e.at <= at).slice(-count),
    ...events.filter(e => e.at > at).slice(0, count),
  ];
  const nearby = wait || !delayed.length ? around(reads, 2) : [];
  return {
    wait: wait ? pick(wait, ['eventMs', 'handledMs', 'time', 'readyState']) : null,
    reads: [...new Set([...delayed, ...nearby])].map(r =>
      pick(r, ['segment', 'attempt', 'at', 'headers', 'delivered', 'eof', 'failed'])),
    mse: around(mse, 3).map(e => ({
      phase: ['append', 'updateend'].includes(e.phase) ? e.phase : 'unknown',
      ...pick(e, ['at', 'handledMs', 'offset', 'time', 'end']),
    })),
    framesObserved: frames.length,
    frames: around(frames, 2).map(f => pick(f, ['at', 'callbackMs', 'media', 'count'])),
  };
}

// Serialized into Electron main. A native 'show' notification, showInactive()
// returning and a renderer repaint are distinct. Convert timestamps via the
// two time origins for approximate correlation, never for pass/fail decisions.
export function showCaptureWindow({ BrowserWindow }, { url, origin }) {
  const target = BrowserWindow.getAllWindows().find(w => w.webContents.getURL() === url);
  if (!target) return;
  if (!Number.isFinite(origin)) {
    target.showInactive();
    return;
  }
  const offset = performance.timeOrigin - origin;
  const now = () => offset + performance.now();
  const times = {};
  const shown = () => { times.shown = now(); };
  target.once('show', shown);
  globalThis.takeCaptureReturn = () => {
    delete globalThis.takeCaptureReturn;
    target.removeListener('show', shown);
    return times;
  };
  times.call = now();
  target.showInactive();
  times.returned = now();
  times.visible = target.isVisible();
}

// All timestamps below are relative to the renderer request, including when
// waiting predates it. Never forward URLs, long-task attribution or event text.
export function captureReturnEvidence(playback, fragments, native, wait) {
  const request = playback.operations.find(e => e.step === 'show')?.at;
  if (!Number.isFinite(request)) return null;
  const bounded = n => Number.isFinite(n) && Math.abs(n) <= 60000
    ? Math.round(n * 10) / 10 : null;
  const relative = time => Number.isFinite(time) ? bounded(time - request) : null;
  const visible = state => state === 'visible' ? 1 : state === 'hidden' ? 0 : null;
  const playing = wait && playback.transitions.find(e =>
    e.event === 'playing' && Number.isFinite(e.eventMs) && e.eventMs >= wait.eventMs);
  const near = at => {
    // Keep tasks spanning the marker even if their start precedes the window.
    const tasks = fragments.tasks.filter(t =>
      Number.isFinite(t.at) && Number.isFinite(t.duration) && t.duration >= 0 &&
      t.at <= at + 500 && t.at + t.duration >= at - 500);
    const distance = t => Math.max(0, at - t.at - t.duration, t.at - at);
    const mse = phase => fragments.mse.filter(e =>
      e.phase === phase && Number.isFinite(e.at) && Math.abs(e.at - at) <= 500)
      .sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at)).slice(0, 2)
      .map(e => ({ at: relative(e.at), handled: relative(e.handledMs) }));
    return {
      tasks: tasks.sort((a, b) => distance(a) - distance(b)).slice(0, 4)
        .map(t => ({ at: relative(t.at), duration: bounded(t.duration) })),
      appends: mse('append'),
      updates: mse('updateend'),
    };
  };
  return {
    stop: relative(playback.operations.find(e => e.step === 'stop')?.at),
    nativeCall: relative(native?.call),
    nativeReturn: relative(native?.returned),
    nativeShow: relative(native?.shown),
    visibleOnReturn: typeof native?.visible === 'boolean' ? Number(native.visible) : null,
    visibility: playback.transitions.filter(e => e.event === 'visibilitychange').slice(-4)
      .map(e => ({ at: relative(e.eventMs), handled: relative(e.handledMs), visible: visible(e.visibility) })),
    end: relative(playback.observedUntil),
    visibleAtEnd: visible(playback.visibilityAtEnd),
    wait: relative(wait?.eventMs),
    handled: relative(wait?.handledMs),
    playing: relative(playing?.eventMs),
    taskObserver: typeof fragments.taskObserver === 'boolean' ? Number(fragments.taskObserver) : null,
    nearShow: near(request),
    nearWait: Number.isFinite(wait?.eventMs) ? near(wait.eventMs) : null,
  };
}
