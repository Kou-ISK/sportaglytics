import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

export async function switchReviewTimeline(page, timeline, first) {
  const selector = page.getByRole('combobox', { name: '表示するタイムライン' });
  if (first) {
    await timeline.getByTestId('timeline-instance-other').waitFor();
    await selector.filter({ hasText: 'Other.SCTimeline' }).click();
    await page.getByRole('option', { name: 'Match.SCTimeline' }).click();
  }
  await selector.filter({ hasText: 'Match.SCTimeline' }).waitFor();
  await timeline
    .getByTestId('timeline-instance-other')
    .waitFor({ state: 'detached' });
}

export function reviewClip(document) {
  assert.equal(document.version, 3);
  assert.equal(document.timelines.length, 2);
  const other = document.timelines.find((t) => t.name === 'Other.SCTimeline')
    .document.instances;
  assert.equal(other.length, 1);
  assert.deepEqual(
    [other[0].id, other[0].memo, other[0].startTime, other[0].endTime],
    ['other', 'unchanged', 2, 3],
  );
  return document.timelines.find((t) => t.name === 'Match.SCTimeline').document
    .instances[0];
}

export async function verifyAudioCopies({
  ffmpeg,
  ffprobe,
  dir,
  source,
  angles,
  provenance,
}) {
  assert.equal(provenance.workingAudio, 'omit-muted-tracks');
  assert.deepEqual(
    provenance.audioSettings.map((a) => [a.angleId, a.isAudioMuted]),
    [
      ['sportscode-Stream0000', false],
      ['sportscode-Stream0001', true],
    ],
  );
  const audio = (file) =>
    execFileSync(
      ffprobe,
      [
        '-v',
        'error',
        '-select_streams',
        'a',
        '-show_entries',
        'stream=codec_name',
        '-of',
        'csv=p=0',
        file,
      ],
      { encoding: 'utf8' },
    ).trim();
  const frames = (file) =>
    execFileSync(
      ffmpeg,
      [
        '-v',
        'error',
        '-i',
        file,
        '-map',
        '0:v:0',
        '-fps_mode',
        'passthrough',
        '-f',
        'framehash',
        '-hash',
        'sha256',
        'pipe:1',
      ],
      { encoding: 'utf8' },
    )
      .split(/\r?\n/)
      .filter((s) => s && !s.startsWith('#'));
  for (const [i, angle] of angles.entries()) {
    for (const [j, clip] of angle.clips.entries()) {
      const working = path.join(dir, clip.relativePath);
      const original = path.join(
        source,
        'Video',
        'Stream000' + i,
        'ABCD'[i * 2 + j] + '.mp4',
      );
      assert.equal(audio(original), 'aac');
      assert.equal(audio(working), i ? '' : 'aac');
      if (!i)
        assert.deepEqual(
          await fs.readFile(working),
          await fs.readFile(original),
        );
      else {
        const expected = frames(original);
        assert.equal(expected.length, 300);
        assert.deepEqual(frames(working), expected);
      }
    }
  }
  console.log(
    'PASS mute two clips: 600 frames with matching times, no secondary audio, original master bytes',
  );
}

// The dual clip follows the existing primary-audio policy. Check actual signal
// both sides of the cut and during the secondary gap, not just the track count.
export function verifyExportTones(ffmpeg, movie, positions = [2, 7.3, 9]) {
  for (const position of positions) {
    const pcm = execFileSync(ffmpeg, [
      '-v',
      'error',
      '-ss',
      String(position),
      '-i',
      movie,
      '-t',
      '0.25',
      '-map',
      '0:a:0',
      '-ac',
      '1',
      '-ar',
      '8000',
      '-f',
      's16le',
      'pipe:1',
    ]);
    assert.ok(pcm.length >= 4000);
    const amplitude = (hz) => {
      let real = 0,
        imag = 0;
      for (let i = 0; i < 2000; i++) {
        const phase = (2 * Math.PI * i * hz) / 8000;
        real += pcm.readInt16LE(2 * i) * Math.cos(phase);
        imag += pcm.readInt16LE(2 * i) * Math.sin(phase);
      }
      return Math.hypot(real, imag) / 1000;
    };
    assert.ok(amplitude(440) > 500, 'primary audio at ' + position);
    assert.ok(amplitude(880) < 80, 'muted secondary absent at ' + position);
  }
  console.log(
    'PASS confirmed SCVideo dual export tone before, during and after gap',
  );
}
