import { getFfprobePath } from '../mediaTools';
import { runMediaProcess } from './mediaProcessRunner';

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const number = (value: unknown): number =>
  typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? Number(value) : NaN;
const fps = (value: unknown): number => {
  if (typeof value !== 'string' || !/^\d+\/\d+$/.test(value)) return NaN;
  const [n, d] = value.split('/').map(Number);
  return n > 0 && d > 0 ? n / d : NaN;
};
const decode = (raw: string): Record<string, unknown> => {
  const value: unknown = JSON.parse(raw);
  if (!record(value)) throw new Error('Cannot verify fallback video');
  return value;
};
const frameTimes = (value: unknown): number[] => {
  if (!Array.isArray(value) || !value.every(record)) throw new Error('Cannot verify fallback frames');
  return value.map((f) => number(f.best_effort_timestamp_time)).filter(Number.isFinite);
};
const probe = async (file: string, interval: string, signal?: AbortSignal, stream = 'v:0'): Promise<Record<string, unknown>> => {
  const result = await runMediaProcess(getFfprobePath(), [
    '-v', 'error', '-select_streams', stream, '-read_intervals', interval,
    '-show_streams', '-show_format', '-show_frames',
    '-show_entries', 'stream=codec_type,codec_name,sample_rate,avg_frame_rate,start_time,duration:format=start_time,duration:frame=best_effort_timestamp_time',
    '-of', 'json', file,
  ], { timeoutMs: 15000, maxOutputBytes: 65536, signal });
  signal?.throwIfAborted();
  return decode(result.stdout);
};
/** Samples decoded first/last video frames before publication. It does not prove visual identity or full synchronization. */
export const qualifySilentFallback = async (file: string, duration: number, signal?: AbortSignal): Promise<void> => {
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('Invalid fallback duration');
  const first = await probe(file, '%+#256', signal);
  const streams = first.streams;
  if (!Array.isArray(streams) || streams.length !== 1 || !record(streams[0]) || streams[0].codec_type !== 'video' || !record(first.format)) throw new Error('Fallback video stream missing');
  const rate = fps(streams[0].avg_frame_rate);
  if (!Number.isFinite(rate) || rate < 1 || rate > 240) throw new Error('Fallback frame rate unavailable');
  const frame = 1 / rate;
  const start = number(streams[0].start_time);
  const length = number(streams[0].duration);
  const formatStart = number(first.format.start_time);
  const formatLength = number(first.format.duration);
  const initial = frameTimes(first.frames);
  if (![start, length, formatStart, formatLength].every(Number.isFinite) || Math.abs(start) > frame || Math.abs(formatStart) > frame || Math.abs(length - duration) > frame || Math.abs(formatLength - duration) > frame || !initial.some((pts) => pts >= -frame && pts <= frame)) throw new Error('Fallback video range unavailable');
  const last = await probe(file, `${Math.max(0, duration - frame * 2)}%+#256`, signal);
  const ending = frameTimes(last.frames);
  if (!ending.some((pts) => pts >= duration - frame * 2 && pts < duration + frame)) throw new Error('Fallback end frame unavailable');
};

/** Apply the same decoded video bounds, and require the selected AAC interval. */
export const qualifyEncodedAvFallback = async (file: string, duration: number, signal?: AbortSignal): Promise<void> => {
  await qualifySilentFallback(file, duration, signal);
  const audio = await probe(file, '%+#4', signal, 'a:0');
  const tracks = audio.streams;
  if (!Array.isArray(tracks) || tracks.length !== 1 || !record(tracks[0]) || tracks[0].codec_name !== 'aac')
    throw new Error('Fallback audio stream missing');
  const rate = number(tracks[0].sample_rate);
  const start = number(tracks[0].start_time);
  const length = number(tracks[0].duration);
  if (!Number.isInteger(rate) || rate < 8000 || rate > 384000 || !Number.isFinite(start) || !Number.isFinite(length))
    throw new Error('Fallback audio timing unavailable');
  const packet = 1024 / rate;
  if (Math.abs(start) > packet || Math.abs(length - duration) > packet ||
      !frameTimes(audio.frames).some((pts) => Math.abs(pts) <= packet))
    throw new Error('Fallback audio range unavailable');
  // MP4 movie edits and the AAC track can both express this end exactly.
  const milliseconds = duration * 1000;
  const samples = duration * rate;
  if (Math.abs(milliseconds - Math.round(milliseconds)) < 1e-6 &&
      Math.abs(samples - Math.round(samples)) < 1e-4 &&
      (Math.abs(start) > 2 / rate || Math.abs(start + length - duration) > 2 / rate))
    throw new Error('Fallback audio sample range unavailable');
  const last = await probe(file, `${Math.max(0, duration - 2 * packet)}%+#256`, signal, 'a:0');
  if (!frameTimes(last.frames).some((pts) => pts >= duration - 2 * packet && pts < duration + packet))
    throw new Error('Fallback end audio unavailable');
};
