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
      // Rounding a JS seek just below the boundary can move it into the next frame.
      return (
        timestamp === Math.round(pts * 1_000_000) &&
        duration !== null &&
        duration > 0 &&
        target >= timestamp / 1_000_000 &&
        target < (timestamp + duration) / 1_000_000
      );
    } finally {
      frame.close();
    }
  } catch {
    // The element may have lost its source or lack readable decoder metadata.
    return false;
  }
};
