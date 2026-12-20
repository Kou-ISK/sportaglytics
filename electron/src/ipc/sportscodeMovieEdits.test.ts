import { expect, it } from 'vitest';
import { movieGapPlan } from './sportscodeMovieEdits';

function words(...numbers: number[]): Buffer {
  const data = Buffer.alloc(4 * numbers.length);
  numbers.forEach((n, i) => data.writeUInt32BE(n >>> 0, i * 4));
  return data;
}
function box(name: string, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts);
  return Buffer.concat([words(8 + body.length), Buffer.from(name), body]);
}

// 1000 movie ticks/s, 25000 video ticks/s. Every sample spans 1000 video
// ticks. Sample 151 starts the second visible run.
function movie({
  second = 150000, key = 151, duration = 6000, rate = 65536,
  audio = false, reordered = false, empty = -1, edits = true,
} = {}): Buffer {
  const table = box('stbl',
    box('stsd', words(0, 1), box('avc1')),
    box('stts', words(0, 1, 300, 1000)),
    box('stss', words(0, 2, 1, key)),
    reordered ? box('ctts') : Buffer.alloc(0),
  );
  const entries = edits
    ? words(0, 4, 1000, empty, 65536, duration, 0, 65536, 1000, empty, 65536, 6000, second, rate)
    : words(0, 1, 12000, 0, 65536);
  return Buffer.concat([
    box('mvhd', words(0, 0, 0, 1000, 14000)),
    box('trak',
      box('tkhd', words(0, 0, 0, 1, 0, 14000)),
      box('edts', box('elst', entries)),
      box('mdia',
        box('mdhd', words(0, 0, 0, 25000, 300000)),
        box('hdlr', words(0, 0), Buffer.from('vide')),
        box('minf', table),
      ),
    ),
    audio ? box('trak', box('mdia', box('hdlr', words(0, 0), Buffer.from('soun')))) : Buffer.alloc(0),
  ]);
}

it('uses explicit empty edits and the two time scales, without any recording date', () => {
  expect(movieGapPlan(movie())).toEqual([
    { timelineStartSeconds: 1, durationSeconds: 6, mediaStartSeconds: 0, frames: 150 },
    { timelineStartSeconds: 8, durationSeconds: 6, mediaStartSeconds: 6, frames: 150 },
  ]);
});

it('does not split ordinary movies, or infer blanks from non-empty entries', () => {
  expect(movieGapPlan(movie({ edits: false }))).toBeNull();
  expect(movieGapPlan(movie({ empty: 0 }))).toBeNull();
  expect(movieGapPlan(box('mdat', movie()))).toBeNull();
});

it.each([
  {second: 0}, {second: 150001}, {second: -1}, {key: 152}, {duration: 5999},
  {rate: 0}, {rate: 131072}, {audio: true}, {reordered: true},
])('refuses lossy or ambiguous blank-edit plans %j', (change) => {
  expect(() => movieGapPlan(movie(change))).toThrow('空白区間');
});
