import { H264_ENCODER_ARGS } from '../mediaTools';
import { meetingAudioProfile, parseMeetingAudio } from './meetingAudioProfile';
import { orientedGeometry } from './exportVideoGeometry';
import { probeMediaTracks } from './packageMediaCompositionService';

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

// The concat demuxer uses input zero's stream clocks and track order for every
// packet. Encoding its output cannot undo that interpretation. Decode each
// rendered clip on its own clock, then join only compatible intermediates.
export async function prepareMixedClips(
  files: string[],
  durations?: readonly number[],
) {
  if (!files.length || (durations && durations.length !== files.length))
    throw new Error('書き出す区間の数を確認できません。');
  const inspect = async (file: string) => {
    const { media, video, audio, start } = await probeMediaTracks(file);
    const delay = Number(video.start_time) - start;
    if (!Number.isFinite(delay) || delay < -0.001)
      throw new Error('映像と音声の開始位置を確認できません。');
    return { media, delay, audio: audio ? parseMeetingAudio(audio) : null };
  };
  const sources: Awaited<ReturnType<typeof inspect>>[] = [];
  for (const file of files) sources.push(await inspect(file));
  const canvas = geometry(sources[0].media);
  const fastest = sources
    .map((s) => s.media)
    .reduce((a, b) => (fps(a) >= fps(b) ? a : b));
  const { numerator, denominator } = fastest.frameRate;
  const rate = fps(fastest);
  const audio = sources.some((s) => s.audio)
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
    const args = ['-n', '-xerror', '-i', files[index]];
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
      start,
      duration,
      count,
      videoSeconds: count / rate,
      audioSeconds,
    };
  });
  return { clips, total, hasAudio: !!audio };
}
