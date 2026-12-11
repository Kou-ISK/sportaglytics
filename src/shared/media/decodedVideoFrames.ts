export function decodedVideoFrames(
  video: HTMLVideoElement,
): number | undefined {
  const quality = video.getVideoPlaybackQuality?.();
  if (!quality) return undefined;
  const frames = quality.totalVideoFrames - quality.droppedVideoFrames;
  return Number.isFinite(frames) && frames >= 0 ? frames : undefined;
}
