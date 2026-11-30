// HTML clip players usually align to the package clock when playback stops.
// The first exact reverse command will own that alignment on a direction switch.
export const REVERSE_PAUSE_HANDOFF = 'video-reverse-pause-handoff';
export function beginReversePauseHandoff(): AbortController {
  const handle = new AbortController();
  window.dispatchEvent(
    new CustomEvent(REVERSE_PAUSE_HANDOFF, { detail: handle.signal }),
  );
  return handle;
}
