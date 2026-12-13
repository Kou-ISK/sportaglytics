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
