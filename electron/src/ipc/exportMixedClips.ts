import { H264_ENCODER_ARGS } from '../mediaTools';
import { meetingAudioProfile, parseMeetingAudio } from './meetingAudioProfile';
import { orientedGeometry } from './exportVideoGeometry';
import { SLIDE_WIDTH, SLIDE_HEIGHT } from '../../../src/shared/playlist/playlistSlide';
import { canConcatenateWithoutEncoding } from './exportStreamCopy';
import { parseMediaTracks, probeMediaTracks } from './packageMediaCompositionService';

type Media = Awaited<ReturnType<typeof probeMediaTracks>>['media'];
const fps = (media: Media) =>
  media.frameRate.numerator / media.frameRate.denominator;
const even = (n: number) => Math.max(2, 2 * Math.round(n / 2));

function geometry(media: Media) {
  const { width, height, sar } = orientedGeometry(media);
  return {
    width: even(width),
    height: even(height),
    aspect: (width * sar) / height,
  };
}

// A full-length audio track can hide missing video. Verify rendered samples
// and frame counts before a temporary MOV can enter the final join.
export async function verifyMixedClip(
  file: string,
  clip: {
    count: number;
    videoSeconds: number;
    audioSeconds: number | null;
  },
) {
  const { video, audio } = await probeMediaTracks(file);
  const valid = (stream: typeof video, duration: number) =>
    Math.abs(Number(stream.start_time)) < 0.001 &&
    Math.abs(Number(stream.duration) - duration) < 0.001;
  if (
    Number(video.nb_frames) !== clip.count ||
    !valid(video, clip.videoSeconds)
  )
    throw new Error('指定した区間の映像が不足しているため、結合できません。');
  if (
    clip.audioSeconds === null
      ? audio
      : !audio || !valid(audio, clip.audioSeconds)
  )
    throw new Error('指定した区間の音声の長さを確認できません。');
}

export function describeSource({ media, video, audio, start }: Awaited<ReturnType<typeof probeMediaTracks>>) {
  const delay = Number(video.start_time) - start;
  if (!Number.isFinite(delay) || delay < -0.001)
    throw new Error('映像と音声の開始位置を確認できません。');
  return { media, delay, audio: audio ? parseMeetingAudio(audio) : null };
}

type Source = ReturnType<typeof describeSource>;
const meeting = {
  width: SLIDE_WIDTH, height: SLIDE_HEIGHT,
  frameRate: { numerator: 30, denominator: 1 },
};

// Only rendered temporary files in this join are eligible. Keep compact facts
// by input index, never a cross-export path cache or an unbounded probe dump.
export async function planClipJoin(
  files: string[], durations?: readonly number[], slides?: ReadonlySet<number>,
) {
  const observed = new Map<number, Source>();
  if (!slides?.size && await canConcatenateWithoutEncoding(files, (index, parsed) => {
    try {
      observed.set(index, describeSource(parseMediaTracks(parsed, files[index])));
    } catch {
      // Unusable optional data: regular inspection still applies for mixed clips.
    }
  })) return null;
  return prepareMixedClips(files, durations, slides, observed);
}

// The concat demuxer uses input zero's stream clocks and track order for every
// packet. Decode each clip on its own clock and verify every intermediate.
export async function prepareMixedClips(
  files: string[],
  durations?: readonly number[],
  slides?: ReadonlySet<number>,
  observed = new Map<number, Source>(),
  starts?: readonly number[],
) {
  if (!files.length || (durations && durations.length !== files.length) ||
      (slides?.size && !durations))
    throw new Error('書き出す区間の数を確認できません。');
  const sources: Source[] = [];
  for (const [i, file] of files.entries()) {
    if (slides?.has(i)) {
      sources.push({ media: { ...meeting, durationSeconds: durations?.[i] ?? 0, hasAudio: false }, delay: 0, audio: null });
    } else {
      sources.push(observed.get(i) ?? describeSource(await probeMediaTracks(file)));
    }
  }
  const canvas = slides?.size ? meeting : geometry(sources[0].media);
  const fastest = slides?.size ? { ...sources[0].media, ...meeting } : sources
    .map((s) => s.media)
    .reduce((a, b) => (fps(a) >= fps(b) ? a : b));
  const { numerator, denominator } = fastest.frameRate;
  const rate = fps(fastest);
  const audio = slides?.size || sources.some((s) => s.audio)
    ? meetingAudioProfile(sources.map((s) => s.audio))
    : null;
  let total = 0;
  let frames = 0;
  let samples = 0;
  const clips = sources.map((source, index) => {
    const duration = durations?.[index] ?? source.media.durationSeconds;
    if (!Number.isFinite(duration) || duration <= 0)
      throw new Error('書き出す区間の長さを確認できません。');
    const start = total;
    total += duration;
    // Round boundaries, not lengths. Fractional frame errors otherwise
    // accumulate across the match and move later events relative to audio.
    const endFrame = Math.round(total * rate);
    const count = endFrame - frames;
    if (count < 1 || !Number.isSafeInteger(endFrame))
      throw new Error('映像のフレームより短い区間は結合できません。');
    frames = endFrame;
    const { aspect } = geometry(source.media);
    const w = Math.min(canvas.width, even(canvas.height * aspect));
    const h = Math.min(canvas.height, even(canvas.width / aspect));
    const video = [
      'setpts=PTS-STARTPTS',
      'fps=' + numerator + '/' + denominator,
      'scale=' + w + ':' + h,
      'setsar=1',
      'pad=' + canvas.width + ':' + canvas.height + ':(ow-iw)/2:(oh-ih)/2',
      // Input timestamps are relative to the container. Keep the audio on
      // that clock and restore any late first picture with black, not a
      // preview of an event that has not happened yet.
      'tpad=start=' +
        Math.round(source.delay * rate) +
        ':start_mode=add:stop_mode=clone:stop=1',
      'trim=end_frame=' + count,
    ].join(',');
    const args = ['-n', '-xerror'];
    if (slides?.has(index))
      args.push('-f', 'image2', '-loop', '1', '-framerate', '30',
        '-c:v', 'png', '-t', String(duration));
    if (starts) args.push('-ss', String(starts[index]), '-t', String(duration));
    args.push('-i', files[index]);
    if (audio && !source.audio)
      args.push(
        '-f',
        'lavfi',
        '-i',
        'anullsrc=r=' + audio.rate + ':cl=' + audio.layout,
      );
    args.push(
      '-map',
      '0:v:0',
      '-vf',
      video,
      ...H264_ENCODER_ARGS,
      ...(slides?.size && !H264_ENCODER_ARGS.includes('-pix_fmt') ? ['-pix_fmt', 'yuv420p'] : []),
      '-video_track_timescale',
      '90000',
    );
    let audioSeconds = null;
    if (audio) {
      // Encode AAC only once, after joining. Separate AAC encodes insert
      // encoder priming samples at each cut, including silent video inputs.
      const endSample = Math.round(total * audio.rate);
      args.push(
        '-map',
        source.audio ? '0:a:0' : '1:a:0',
        '-af',
        'aresample=' +
          audio.rate +
          ':first_pts=0,apad,atrim=end_sample=' +
          (endSample - samples),
        '-ac',
        String(audio.channels),
        '-channel_layout',
        audio.layout,
        '-c:a',
        'pcm_s16le',
      );
      audioSeconds = (endSample - samples) / audio.rate;
      samples = endSample;
    }
    return {
      args,
      filter: video,
      start,
      duration,
      count,
      videoSeconds: count / rate,
      audioSeconds,
    };
  });
  return { clips, total, hasAudio: !!audio };
}
