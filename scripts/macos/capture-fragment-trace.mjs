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
  if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
    observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (tasks.length < 512) tasks.push({ at: entry.startTime, duration: entry.duration });
      }
    });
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
    observer?.disconnect();
    return { reads, mse, frames, tasks };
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
