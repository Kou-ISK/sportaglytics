import { H264_ENCODER_ARGS } from '../mediaTools';
import type { ClipExportItem } from './exportHandlers.types';
import { describeSource, prepareMixedClips } from './exportMixedClips';
import type { PreparedExportSources } from './exportSourcePreparation';
import {
  getClipExportSources,
  type ExportSourceSelection,
} from './exportSourceSelection';
import { probeMediaTracks } from './packageMediaCompositionService';

// For a group mixing a composed timeline and simple cuts, trim while making
// verified MOVs or a single checked output. Do not encode AAC or remux an entire composed clip just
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
  const mixed = await prepareMixedClips(
    cuts.map((c) => c.sourcePath),
    cuts.map((c) => c.duration),
    undefined,
    observed,
    cuts.map((c) => c.start),
  );
  return { ...mixed, graph: compileRanges(cuts, mixed, observed) };
}

// The inputs were checked above, including every cut's presentation origin,
// frame boundary, stream count and audio layout. Keep a small, bounded set of
// decoders open and use a single encoder. Larger jobs, fractional output
// clocks and non-standard audio keep the per-MOV verification path.
function compileRanges(
  cuts: { sourcePath: string; start: number }[],
  mixed: Awaited<ReturnType<typeof prepareMixedClips>>,
  facts: Map<number, ReturnType<typeof describeSource>>,
) {
  if (cuts.length > 4 || mixed.total > 120) return;
  const args = ['-n', '-xerror'];
  const filters: string[] = [];
  let frames = 0;
  for (const [i, clip] of mixed.clips.entries()) {
    const source = facts.get(i);
    if (
      !source ||
      // An isolated frame has no second PTS from which video concat can
      // derive the next boundary. Keep its explicit MOV duration.
      clip.count < 2 ||
      source.media.width * source.media.height > 1920 * 1080 ||
      (source.audio && source.audio.channels !== 2) ||
      Math.abs(clip.videoSeconds - clip.duration) > 1e-7 ||
      clip.audioSeconds === null ||
      Math.abs(clip.audioSeconds - clip.duration) > 1e-7 ||
      Math.abs(clip.duration * 30 - clip.count) > 1e-6
    )
      return;
    args.push('-ss', String(cuts[i].start), '-t', String(clip.duration), '-i', cuts[i].sourcePath);
    frames += clip.count;
    filters.push(`[${i}:v:0]${clip.filter},format=yuv420p[v${i}]`);
    const audio = source.audio
      ? `[${i}:a:0]aresample=48000:first_pts=0,apad`
      : 'anullsrc=r=48000:cl=stereo';
    filters.push(`${audio},atrim=end_sample=${clip.count * 1600}[a${i}]`);
  }
  // Concat audio and video separately: never pad a short video track up
  // to the duration of its audio. Every branch is capped at its own count.
  // With passthrough timestamps a missing frame cannot be duplicated by
  // the muxer to satisfy the total checked before publication.
  const inputs = (kind: string) => cuts.map((_, i) => `[${kind}${i}]`).join('');
  filters.push(
    inputs('v') + `concat=n=${cuts.length}:v=1:a=0[outv]`,
    inputs('a') + `concat=n=${cuts.length}:v=0:a=1[outa]`,
  );
  args.push(
    '-filter_complex', filters.join(';'), '-map', '[outv]', '-map', '[outa]',
    '-fps_mode', 'passthrough', ...H264_ENCODER_ARGS, '-video_track_timescale', '90000',
    '-c:a', 'aac', '-movflags', '+faststart',
  );
  return { args, count: frames, videoSeconds: frames / 30, audioSeconds: frames / 30 };
}
