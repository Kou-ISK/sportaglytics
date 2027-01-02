import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { ffmpegPath, ffprobePath } from './media-tool-paths.mjs';

// The cold-reopened interval is 2.25–3.25 in the match and 0.25–1.25 in
// the second camera's blue file. Its preceding segment is red.
export function verifyClockMovie(file) {
  checkMovie(file, 1, 'BBBBBBBBBB');
}
export function verifySequenceMovie(file) {
  checkMovie(file, 2, 'GGGGGGGGGGRRRRRBBBBB');
}
export function verifyParallelMovie(file) {
  checkMovie(file, 2.25, 'RRRGGGBBB', 4);
}
function checkMovie(file, seconds, colors, fps = 10) {
  const options = { timeout: 15000, killSignal: 'SIGKILL' };
  const { format, streams } = JSON.parse(
    execFileSync(
      ffprobePath,
      [
        '-v',
        'error',
        '-select_streams',
        'v',
        '-show_entries',
        'format=duration:stream=duration,start_time',
        '-of',
        'json',
        file,
      ],
      options,
    ),
  );
  assert.equal(streams.length, 1);
  assert.ok(Math.abs(Number(streams[0].start_time)) < 0.001);
  for (const item of [streams[0], format])
    assert.ok(Math.abs(Number(item.duration) - seconds) < 0.05);
  const sample = execFileSync(
    ffmpegPath,
    [
      '-v',
      'error',
      '-i',
      file,
      '-vf',
      `fps=${fps},scale=1:1`,
      '-pix_fmt',
      'rgb24',
      '-f',
      'rawvideo',
      'pipe:1',
    ],
    options,
  );
  assert.equal(sample.length, colors.length * 3);
  for (let i = 0; i < sample.length; i += 3) {
    const channel = 'RGB'.indexOf(colors[i / 3]);
    for (let c = 0; c < 3; c++)
      assert.ok(
        c === channel
          ? sample[i + c] > (c === 1 ? 90 : 150)
          : sample[i + c] < 50,
        'expected the saved camera and clip at frame ' + i / 3,
      );
  }
}
