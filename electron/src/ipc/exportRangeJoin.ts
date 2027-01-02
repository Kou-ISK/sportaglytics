import type { ClipExportItem } from './exportHandlers.types';
import { describeSource, prepareMixedClips } from './exportMixedClips';
import type { PreparedExportSources } from './exportSourcePreparation';
import {
  getClipExportSources,
  type ExportSourceSelection,
} from './exportSourceSelection';
import { probeMediaTracks } from './packageMediaCompositionService';

// For a group mixing a composed timeline and simple cuts, trim while making
// the verified MOVs. Do not encode AAC or remux an entire composed clip just
// to decode it immediately afterwards. All other groups use the normal path.
export async function planRangeJoin(
  clips: ClipExportItem[],
  selection: ExportSourceSelection,
  indexes: ReadonlyMap<ClipExportItem, number>,
  prepared: PreparedExportSources,
) {
  if (clips.length < 2) return;
  const cuts = [];
  for (const clip of clips) {
    if (
      clip.slideFrame ||
      clip.freezeAt != null ||
      clip.freezeFrames?.length ||
      clip.annotationPngPrimary ||
      clip.annotationPngSecondary ||
      clip.motionOverlays?.length ||
      clip.chromaKey ||
      (clip.audioTrackIndex ?? 0) !== 0
    )
      return;
    const paths = getClipExportSources(clip, selection);
    const index = indexes.get(clip);
    if (index === undefined || paths.length !== 1) return;
    const source = prepared.get(index)?.get(paths[0]);
    if (
      !source ||
      !/\.(?:mp4|mov|m4v)$/i.test(source.sourcePath) ||
      /^https?:/i.test(source.sourcePath)
    )
      return;
    const start = clip.startTime - source.timeOrigin;
    const duration = clip.endTime - clip.startTime;
    if (
      !Number.isFinite(start) ||
      start < 0 ||
      !Number.isFinite(duration) ||
      duration <= 0 ||
      (source.kind === 'materialized' && start !== 0)
    )
      return;
    // Only use a directly sampled cut when it is silent. A partially cut
    // soundtrack may have codec priming or run on a separate clock.
    if (source.kind === 'direct' && clip.audioTrackIndex !== undefined) return;
    cuts.push({ ...source, start, duration });
  }
  if (
    !cuts.some((c) => c.kind === 'materialized') ||
    !cuts.some((c) => c.kind === 'direct')
  )
    return;

  const observed = new Map<number, ReturnType<typeof describeSource>>();
  const aligned = (n: number) => Math.abs(n - Math.round(n)) < 1e-6;
  for (let i = 0; i < cuts.length; i += 4) {
    const group = cuts.slice(i, i + 4);
    const facts = await Promise.all(
      group.map((c) => probeMediaTracks(c.sourcePath)),
    );
    for (const [
      j,
      { video, audio, media, streamCount, start },
    ] of facts.entries()) {
      const cut = group[j];
      const end = cut.start + cut.duration;
      const rate = media.frameRate.numerator / media.frameRate.denominator;
      if (
        cut.kind === 'direct'
          ? !!audio
          : !audio ||
            Number(audio.start_time) !== 0 ||
            Number(audio.duration) !== cut.duration ||
            Number(video.duration) !== cut.duration ||
            !('sample_rate' in audio) ||
            audio.sample_rate !== '48000' ||
            !('channel_layout' in audio) ||
            audio.channel_layout !== 'stereo'
      )
        return;
      if (
        start !== 0 ||
        Number(video.start_time) !== 0 ||
        streamCount !== (audio ? 2 : 1) ||
        video.codec_type !== 'video' ||
        !video.width ||
        !video.height ||
        media.rotation ||
        media.sampleAspectRatio !== 1 ||
        !video.avg_frame_rate ||
        !/^\d+\/[1-9]\d*$/.test(video.avg_frame_rate) ||
        rate <= 0 ||
        rate > 240 ||
        video.avg_frame_rate !== video.r_frame_rate ||
        !(Number(video.duration) >= end) ||
        !aligned(cut.start * rate) ||
        !aligned(end * rate) ||
        Math.abs(Number(video.nb_frames) - Number(video.duration) * rate) >
          0.001 ||
        !Number.isSafeInteger(Number(video.nb_frames))
      )
        return;
      observed.set(i + j, describeSource(facts[j]));
    }
  }
  return prepareMixedClips(
    cuts.map((c) => c.sourcePath),
    cuts.map((c) => c.duration),
    undefined,
    observed,
    cuts.map((c) => c.start),
  );
}
