// Use event creation time, not dispatch order. Missing or truncated history
// cannot establish that a seek never occurred.
export function captureWaitTiming(wait, transitions, trace, operations = []) {
  const at = wait.eventMs;
  const bounded = (value) =>
    Number.isFinite(value) && value >= 0 && value <= 60000
      ? Math.round(value)
      : 'unknown';
  const last = (type) =>
    transitions.findLast(
      (event) => event.event === type && event.eventMs <= at,
    );
  const resume = transitions.find(
    (event) => event.event === 'playing' && event.eventMs >= at,
  );
  const sample = trace.findLast((entry) => entry.wallMs <= at);
  const marker = operations.findLast((entry) => entry.at <= at);
  const known = ['arm', 'start', 'hidden', 'stop', 'show'].includes(
    marker?.step,
  );
  return (
    ' operation=' +
    (known ? marker.step : 'unknown') +
    ' since_ms=' +
    bounded(at - marker?.at) +
    ' seek_start_age_ms=' +
    bounded(at - last('seeking')?.eventMs) +
    ' seek_end_age_ms=' +
    bounded(at - last('seeked')?.eventMs) +
    ' playing_after_ms=' +
    bounded(resume?.eventMs - at) +
    ' sample_age_ms=' +
    bounded(at - sample?.wallMs) +
    ' sample_ahead_ms=' +
    bounded(
      sample?.bufferedEnd == null
        ? NaN
        : (sample.bufferedEnd - sample.videoTime) * 1000,
    )
  );
}

// Correlate per-track changes using creation times. A later shortage or
// one already recovered before the wait must not replace the first observed
// outstanding event. Correlation alone does not establish the root cause.
export function pendingUnderflows(wait, media) {
  if (media.source !== 'primary' || !Number.isFinite(wait.eventMs)) return [];
  const pending = new Map();
  const ordered = media.events.filter(e =>
    Number.isFinite(e.rendererMs) && e.rendererMs <= wait.eventMs &&
    wait.eventMs - e.rendererMs <= 1000 &&
    ['audio', 'video', 'pipeline'].includes(e.track))
    .sort((a, b) => a.rendererMs - b.rendererMs);
  for (const event of ordered) {
    if (event.state === 'BUFFERING_HAVE_ENOUGH') pending.delete(event.track);
    else if (event.state === 'BUFFERING_HAVE_NOTHING' && !pending.has(event.track)) {
      pending.set(event.track, {
        track: event.track,
        reason: ['DEMUXER_UNDERFLOW', 'DECODER_UNDERFLOW'].includes(event.reason)
          ? event.reason : 'unknown',
        ageUs: Math.round((wait.eventMs - event.rendererMs) * 1000),
      });
    }
  }
  return [...pending.values()];
}

// Exact primary player only. A HAVE_ENOUGH near waiting does not prove an
// earlier underflow. Keep its timing separate from explicit HAVE_NOTHING.
export function capturePipelineTiming(wait, fragments, media) {
  const at = wait.eventMs;
  const bounded = value => Number.isFinite(value) && Math.abs(value) <= 60000
    ? Math.round(value) : 'unknown';
  const events = media.source === 'primary' ? media.events.filter(e =>
    Number.isFinite(e.rendererMs) && Math.abs(e.rendererMs - at) <= 1000) : [];
  const nearest = candidates => candidates.sort((a, b) =>
    Math.abs(a.rendererMs - at) - Math.abs(b.rendererMs - at))[0];
  const enough = track => bounded(nearest(events.filter(e =>
    e.track === track && e.state === 'BUFFERING_HAVE_ENOUGH'))?.rendererMs - at);
  const [empty] = pendingUnderflows(wait, media);
  const track = empty?.track ?? 'unknown';
  const reason = empty?.reason ?? 'unknown';
  const previous = fragments.frames.findLast(f => f.at <= at);
  const next = fragments.frames.find(f => f.at > at);
  const append = fragments.mse.findLast(e => e.phase === 'updateend' && e.at <= at);
  const task = fragments.tasks.find(t => t.at <= at && t.at + t.duration >= at);
  return 'DETAIL capture-pipeline empty=' + track + ' reason=' + reason +
    ' audio_ms=' + enough('audio') + ' video_ms=' + enough('video') +
    ' pipeline_ms=' + enough('pipeline') + ' frame_gap_ms=' + bounded(next?.at - previous?.at) +
    ' callback_ms=' + bounded(previous?.callbackMs - previous?.at) +
    ' append_age_ms=' + bounded(at - append?.at) + ' long_task_ms=' + bounded(task?.duration);
}

export function isCapturePipelineDetail(line) {
  return typeof line === 'string' && line.length < 320 &&
    /^DETAIL capture-pipeline empty=(audio|video|pipeline|unknown) reason=(DEMUXER_UNDERFLOW|DECODER_UNDERFLOW|unknown) audio_ms=(unknown|-?\d{1,4}) video_ms=(unknown|-?\d{1,4}) pipeline_ms=(unknown|-?\d{1,4}) frame_gap_ms=(unknown|\d{1,5}) callback_ms=(unknown|-?\d{1,5}) append_age_ms=(unknown|\d{1,5}) long_task_ms=(unknown|\d{1,5})$/.test(line);
}

// All clocks below are from the same renderer. A range observed when the
// event handler runs cannot establish what the decoder had at event time.
export function captureWaitReport({waits, trace, transitions}) {
  return waits.slice(0, 8).map(wait => {
    const range = wait.ranges.find(([start,end]) => start <= wait.time && wait.time < end);
    const before = trace.filter(s => s.wallMs < wait.eventMs).at(-1);
    const after = trace.find(s => s.wallMs > wait.handledMs);
    const events = transitions.filter(e => e.eventMs > wait.eventMs);
    const resume = events.find(e => e.event === 'playing');
    const seek = events.find(e => e.event === 'seeking');
    const ms = n => Number.isFinite(n) ? Math.round(n) : null;
    const frames = before?.sameSource && wait.sameSource && after?.sameSource &&
      !events.some(e => e.eventMs <= after.wallMs && e.event === 'emptied') &&
      after.totalVideoFrames >= before.totalVideoFrames && after.droppedVideoFrames >= before.droppedVideoFrames;
    return {
      time:wait.time, seeking:wait.seeking, ready:wait.readyState,
      dispatchMs:ms(wait.handledMs - wait.eventMs),
      contiguousMs:range ? ms((range[1] - wait.time)*1000) : 0,
      producerMs:ms((wait.producer?.availableEnd - wait.time)*1000),
      playingMs:ms(resume?.eventMs - wait.eventMs), seekingMs:ms(seek?.eventMs - wait.eventMs),
      sampleMs:frames ? ms(after.wallMs - before.wallMs) : null,
      frames:frames ? after.totalVideoFrames - before.totalVideoFrames : null,
      drops:frames ? after.droppedVideoFrames - before.droppedVideoFrames : null,
    };
  });
}
