import { describe, expect, it } from 'vitest';
import { convertSportscodeNativeTimeline } from './sportscodeNativeTimeline';

const sample = () => ({
  currentPlaybackTime: 7.75,
  timeline: {
    uniqueId: 'example-timeline',
    packagePath: '/not-used/Synthetic.SCVideo',
    currentModifyCount: 1,
    labels: [],
    rows: [
      {
        rowNum: 2,
        uniqueId: 'row-waiting',
        name: '空行',
        color: '#00FF19',
        instances: [],
      },
      {
        rowNum: 1,
        uniqueId: 'row-scrum',
        name: 'スクラム',
        color: '#F08321',
        instances: [
          {
            uniqueId: 'first-instance',
            instanceNum: 1,
            startTime: 4.25,
            endTime: 8.75,
            notes: '日本語のメモ\n2行目',
            sharing: false,
            labels: [
              { group: '攻撃', name: '中央' },
              { group: '防御', name: '中央' },
              { group: '攻撃', name: '中央' },
            ],
          },
        ],
      },
    ],
  },
});
describe('native JSON Sportscode timeline adapter', () => {
  it('preserves IDs, numbered rows, empty rows, colors, exact times, notes and label groups', () => {
    expect(convertSportscodeNativeTimeline(JSON.stringify(sample()))).toEqual({
      version: 2,
      rows: [
        { id: 'row-scrum', name: 'スクラム', color: '#F08321' },
        { id: 'row-waiting', name: '空行', color: '#00FF19' },
      ],
      instances: [
        {
          id: 'first-instance',
          actionName: 'スクラム',
          startTime: 4.25,
          endTime: 8.75,
          memo: '日本語のメモ\n2行目',
          labels: sample().timeline.rows[1].instances[0].labels,
        },
      ],
    });
  });

  it('does not rebase a nonzero first clip or merge overlapping clips on one row', () => {
    const fixture = sample();
    const row = fixture.timeline.rows[1];
    row.instances.push({
      ...row.instances[0],
      uniqueId: 'overlap',
      instanceNum: 2,
      startTime: 7.5,
      endTime: 11.625,
    });
    const converted = convertSportscodeNativeTimeline(JSON.stringify(fixture));
    expect(
      converted.instances.map(({ id, startTime, endTime }) => [
        id,
        startTime,
        endTime,
      ]),
    ).toEqual([
      ['first-instance', 4.25, 8.75],
      ['overlap', 7.5, 11.625],
    ]);
  });

  it('does not silently combine distinct equal-named rows or repeated indices', () => {
    const { timeline } = sample();
    timeline.rows[0].name = timeline.rows[1].name;
    expect(() =>
      convertSportscodeNativeTimeline(JSON.stringify({ timeline })),
    ).toThrow();
    timeline.rows[0].name = '別行';
    timeline.rows[0].rowNum = timeline.rows[1].rowNum;
    expect(() =>
      convertSportscodeNativeTimeline(JSON.stringify({ timeline })),
    ).toThrow();
  });

  it('rejects ambiguous or invalid clip structures before replacing a document', () => {
    const data = sample();
    const row = data.timeline.rows[1];
    const clip = row.instances[0];
    row.instances.push(clip);
    expect(() =>
      convertSportscodeNativeTimeline(JSON.stringify(data)),
    ).toThrow();
    row.instances.pop();
    clip.endTime = 1;
    expect(() =>
      convertSportscodeNativeTimeline(JSON.stringify(data)),
    ).toThrow();
    expect(() =>
      convertSportscodeNativeTimeline('{"timeline":{"rows":[]}}'),
    ).toThrow();
    expect(() => convertSportscodeNativeTimeline('not JSON')).toThrow();
  });
});
