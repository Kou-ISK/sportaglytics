/** Verify the interval of the frame the compositor just reported. Both
 * WebCodecs timestamps and durations are integer microseconds. */
export const decodedFrameCoversTime = (
  video: HTMLVideoElement,
  pts: number,
  target: number,
): boolean => {
  if (typeof VideoFrame === 'undefined') return false;
  try {
    const frame = new VideoFrame(video);
    try {
      const { timestamp, duration } = frame;
      const requested = Math.round(target * 1_000_000);
      return (
        timestamp === Math.round(pts * 1_000_000) &&
        duration !== null &&
        duration > 0 &&
        requested >= timestamp &&
        requested < timestamp + duration
      );
    } finally {
      frame.close();
    }
  } catch {
    // The element may have lost its source or lack readable decoder metadata.
    return false;
  }
};
