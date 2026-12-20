import { probeMedia } from '../ipc/packageMediaCompositionService';
import { runMediaProcess } from '../ipc/mediaProcessRunner';
import { H264_ENCODER_ARGS } from '../mediaTools';
import { ensureWindowsH264Encoder } from '../windowsH264Capability';
import type { EmbeddedRange } from './embeddedTimeline';
import {
  overlappingEmbeddedAudio,
  validateEmbeddedTracks,
} from './validateEmbeddedOutput';

// Export's presentation mix uses the first track only. A standalone Playlist
// must preserve each overlapping audio track independently and leave a
// completely muted angle without audio. Never use another angle to fill gaps.
export async function composeEmbedded(
  ffmpeg: string,
  range: EmbeddedRange,
  output: string,
  duration: number,
): Promise<void> {
  const { segments, anchor } = range;
  const first = await probeMedia(anchor);
  const rotated = Math.abs(first.rotation ?? 0) % 180 === 90;
  const w = rotated ? first.height : first.width;
  const h = rotated ? first.width : first.height;
  const width = w - (w % 2),
    height = h - (h % 2);
  const { numerator, denominator } = first.frameRate;
  const fps = numerator / denominator;
  if (!segments.length || !(fps > 0 && fps <= 240) || width < 2 || height < 2)
    throw Error('PLAYLIST_CLIP_FPS_INVALID');
  const inputs: string[] = [];
  const filters: string[] = [];
  const tracks = new Set<number>();
  const sources: Array<{ input: number; audio: number[] } | undefined> = [];
  let input = 0;
  for (const segment of segments) {
    if (!segment.sourcePath) {
      sources.push(undefined);
      continue;
    }
    const { sourcePath, sourceStart, duration: length } = segment;
    const audio = await overlappingEmbeddedAudio(
      sourcePath,
      sourceStart,
      length,
    );
    for (const index of audio) tracks.add(index);
    sources.push({ input: input++, audio });
    inputs.push(
      '-ss',
      String(sourceStart),
      '-t',
      String(length),
      '-i',
      sourcePath,
    );
  }
  const channels = [...tracks].sort((a, b) => a - b);
  let elapsed = 0;
  for (const [index, segment] of segments.entries()) {
    const source = sources[index];
    // Round cumulative boundaries rather than adding a frame of drift at
    // each cut. Reject a cut shorter than a representable frame.
    const frames =
      Math.round((elapsed + segment.duration) * fps) -
      Math.round(elapsed * fps);
    if (frames < 1)
      throw Error(
        '分割点または空白が1フレームより短いため、映像を同梱できません。',
      );
    const samples =
      Math.round((elapsed + segment.duration) * 48000) -
      Math.round(elapsed * 48000);
    elapsed += segment.duration;
    const rate = `${numerator}/${denominator}`;
    const size = `${width}:${height}`;
    const picture = source
      ? `[${source.input}:v:0]setpts=PTS-STARTPTS,scale=${size}:force_original_aspect_ratio=decrease,pad=${size}:(ow-iw)/2:(oh-ih)/2:black,fps=${rate}:round=up`
      : `color=c=black:s=${width}x${height}:r=${rate}`;
    filters.push(
      `${picture},setsar=1,format=yuv420p,trim=end_frame=${frames},setpts=PTS-STARTPTS[v${index}]`,
    );
    for (const track of channels) {
      const sound = source?.audio.includes(track)
        ? `[${source.input}:a:${track}]aresample=48000:first_pts=0,aformat=channel_layouts=stereo,apad`
        : 'anullsrc=r=48000:cl=stereo';
      filters.push(
        `${sound},atrim=end_sample=${samples},asetpts=PTS-STARTPTS[a${track}_${index}]`,
      );
    }
  }
  const concat = (prefix: string, mode: string): void => {
    const labels = segments.map((_, index) => `[${prefix}${index}]`).join('');
    filters.push(`${labels}concat=n=${segments.length}:${mode}[out${prefix}]`);
  };
  // Keep audio on the sample clock even at fractional frame boundaries.
  concat('v', 'v=1:a=0');
  for (const track of channels) concat(`a${track}_`, 'v=0:a=1');
  if (H264_ENCODER_ARGS.includes('h264_mf'))
    await ensureWindowsH264Encoder(ffmpeg);
  await runMediaProcess(
    ffmpeg,
    [
      '-nostdin',
      '-v',
      'error',
      '-n',
      '-xerror',
      ...inputs,
      '-filter_complex',
      filters.join(';'),
      '-map',
      '[outv]',
      ...channels.flatMap((track) => ['-map', '[outa' + track + '_]']),
      ...H264_ENCODER_ARGS,
      '-c:a',
      'aac',
      '-t',
      String(duration),
      output,
    ],
    { timeoutMs: 6 * 60 * 60 * 1000, maxOutputBytes: 4 * 1024 * 1024 },
  );
  await validateEmbeddedTracks(output, duration, channels.length, true);
}
