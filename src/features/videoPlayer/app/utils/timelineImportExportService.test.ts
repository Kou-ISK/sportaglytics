import { describe, expect, it } from 'vitest';
import type { TimelineData } from '../../../../types/timeline/core';
import { convertSportscodeNativeTimeline } from '../../../../shared/timeline/sportscodeNativeTimeline';
import { convertToSCTimeline } from '../../../../utils/scTimelineConverter';
import {
  buildTimelineExportPlan,
  parseTimelineImportContent,
  prepareTimelineReplacement,
} from './timelineImportExportService';

const sampleTimeline: TimelineData[] = [
  {
    id: 'timeline-1',
    actionName: 'Try',
    startTime: 12,
    endTime: 18,
    memo: '',
    labels: [{ name: 'Positive', group: 'Result' }],
  },
];

describe('timelineImportExportService', () => {
  it('names SCTimeline as JSON without changing its exchange payload', () => {
    const plan = buildTimelineExportPlan('sctimeline', sampleTimeline);
    expect(plan?.defaultFileName).toBe('timeline.SCTimeline');
    expect(plan?.formatLabel).toBe('SCTimeline（JSON）');
    expect(plan?.filters).toEqual([
      { name: 'SCTimeline（JSON）', extensions: ['SCTimeline'] },
    ]);
    expect(JSON.parse(plan?.content ?? 'null')).toMatchObject({
      timeline: {
        packagePath: '',
        rows: [
          {
            name: 'Try',
            instances: [
              {
                uniqueId: 'timeline-1',
                startTime: 12,
                endTime: 18,
                labels: [{ name: 'Positive', group: 'Result' }],
              },
            ],
          },
        ],
      },
    });
  });

  it('round-trips a selected document through the standalone reader, including empty rows', () => {
    const rows = [
      { id: 'unused', name: 'Empty', color: '#abcdef' },
      { id: 'authored', name: 'Try', color: '#225588' },
    ];
    for (const instances of [sampleTimeline, []]) {
      const plan = buildTimelineExportPlan('sctimeline', instances, rows);
      expect(convertSportscodeNativeTimeline(plan!.content)).toEqual({
        version: 2,
        rows,
        instances,
      });
    }
  });

  it('retains events beyond declared rows and supplies their missing row metadata', () => {
    const rows = [{ id: 'empty', name: 'Empty', color: '#123456' }];
    const plan = buildTimelineExportPlan('sctimeline', sampleTimeline, rows);
    const doc = convertSportscodeNativeTimeline(plan!.content);
    expect(doc.rows.map((row) => row.name)).toEqual(['Empty', 'Try']);
    expect(doc.rows[0]).toEqual(rows[0]);
    expect(doc.instances).toEqual(sampleTimeline);
  });

  it('writes an ungrouped label with an empty group accepted by the standalone reader', () => {
    const item = { ...sampleTimeline[0], labels: [{ name: 'Flag' }] };
    const plan = buildTimelineExportPlan('sctimeline', [item]);
    const imported = convertSportscodeNativeTimeline(plan!.content);
    expect(imported.instances[0].labels).toEqual([{ name: 'Flag', group: '' }]);
    expect(item.labels).toEqual([{ name: 'Flag' }]);
  });

  it('builds an export plan for supported formats', () => {
    const plan = buildTimelineExportPlan('csv', sampleTimeline);

    expect(plan).not.toBeNull();
    expect(plan?.defaultFileName).toBe('timeline.csv');
    expect(plan?.formatLabel).toBe('CSV形式');
    expect(plan?.filters).toEqual([{ name: 'CSV形式', extensions: ['csv'] }]);
    expect(plan?.content).toContain('アクション名');
  });

  it('parses standard timeline JSON content', () => {
    const content = JSON.stringify(sampleTimeline);
    const result = parseTimelineImportContent(content);

    expect(result.timeline).toEqual(sampleTimeline);
    expect(result.message).toContain('1件');
  });

  it.each([
    [{ ...sampleTimeline[0], startTime: -1 }],
    [{ ...sampleTimeline[0], endTime: 1 }],
    [{ ...sampleTimeline[0], labels: [{ name: 3 }] }],
    [sampleTimeline[0], sampleTimeline[0]],
    { version: 99, rows: [], instances: [] },
  ])(
    'rejects invalid or unknown imports before replacing a timeline: %j',
    (value) => {
      expect(() => parseTimelineImportContent(JSON.stringify(value))).toThrow();
    },
  );

  it('falls back to SCTimeline content', () => {
    const content = JSON.stringify(convertToSCTimeline(sampleTimeline));
    const result = parseTimelineImportContent(content);

    expect(result.timeline).toHaveLength(1);
    expect(result.timeline[0]?.actionName).toBe('Try');
    expect(result.message).toContain('SCTimeline形式');
  });
});

it.each([
  { startTime: -1 },
  { endTime: 0 },
  { labels: [{ name: 'A', group: 1 }] },
  { labels: [null] },
  { notes: 5 },
  { uniqueId: '' },
])('rejects invalid SCTimeline fields before replacement %j', (fields) => {
  const doc = convertToSCTimeline(sampleTimeline);
  Object.assign(doc.timeline.rows[0].instances[0], fields);
  expect(() => parseTimelineImportContent(JSON.stringify(doc))).toThrow();
});

it('rejects duplicate IDs across imported SCTimeline rows', () => {
  const doc = convertToSCTimeline(sampleTimeline);
  doc.timeline.rows.push({
    ...doc.timeline.rows[0],
    name: 'Other',
    uniqueId: 'other',
    rowNum: 2,
  });
  expect(() => parseTimelineImportContent(JSON.stringify(doc))).toThrow();
});

it('validates even empty rows and never replaces clips with a rows-only SCTimeline', () => {
  for (const rows of [
    [],
    [{ instances: [] }],
    [{ name: 'Empty', instances: [] }],
  ]) {
    expect(() =>
      parseTimelineImportContent(JSON.stringify({ timeline: { rows } })),
    ).toThrow();
  }
  const doc = convertToSCTimeline(sampleTimeline);
  const extra = {
    ...doc.timeline.rows[0],
    name: ' ',
    uniqueId: 'empty',
    rowNum: 2,
    instances: [],
  };
  doc.timeline.rows.push(extra);
  expect(() => parseTimelineImportContent(JSON.stringify(doc))).toThrow();
  extra.name = 'Empty';
  expect(parseTimelineImportContent(JSON.stringify(doc)).timeline).toEqual(
    sampleTimeline,
  );
});

it('checks combined UTF-8 save size before replacing an otherwise valid document', () => {
  const clip = { ...sampleTimeline[0], memo: '録'.repeat(3_000_000) };
  expect(prepareTimelineReplacement([clip], [])).toEqual([clip]);
  const hidden = { ...clip, id: 'other' };
  expect(() =>
    prepareTimelineReplacement([clip], [], {
      version: 3,
      active: 'A',
      timelines: [
        { name: 'A', document: { version: 2, rows: [], instances: [] } },
        { name: 'B', document: { version: 2, rows: [], instances: [hidden] } },
      ],
    }),
  ).toThrow(/サイズ/);
});

it('preserves already scoped clip IDs on either original reimport, even with an empty sibling', () => {
  const [raw] = sampleTimeline;
  for (const active of ['A', 'B']) {
    const scoped = {
      ...raw,
      id: 'st-multi:' + JSON.stringify([active, raw.id]),
    };
    const collection = {
      version: 3 as const,
      active,
      timelines: ['A', 'B'].map((name) => ({
        name,
        document: { version: 2 as const, rows: [], instances: [] },
      })),
    };
    expect(prepareTimelineReplacement([raw], [], collection, [scoped])).toEqual(
      [scoped],
    );
    expect(
      prepareTimelineReplacement([scoped], [], collection, [scoped]),
    ).toEqual([scoped]);
    expect(
      prepareTimelineReplacement([raw], [], collection, [raw, scoped]),
    ).toEqual([raw]);
    expect(() =>
      prepareTimelineReplacement([raw, scoped], [], collection, [scoped]),
    ).toThrow(/重複/);
  }
});
