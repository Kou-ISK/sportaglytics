import { describe, expect, it } from 'vitest';
import { applyLabelsToTimelineSelection } from './applyLabelsToTimelineSelection';

describe('applyLabelsToTimelineSelection', () => {
  it('adds only missing labels to selected items', () => {
    const updates = applyLabelsToTimelineSelection(
      [
        {
          id: 'item-1',
          actionName: 'TeamA Pass',
          startTime: 0,
          endTime: 1,
          memo: '',
          labels: [{ name: 'existing', group: 'tag' }],
        },
      ],
      ['item-1'],
      [
        { name: 'existing', group: 'tag' },
        { name: 'new', group: 'tag' },
      ],
    );

    expect(updates.map(({ id, labels }) => ({ id, labels }))).toEqual([
      {
        id: 'item-1',
        labels: [
          { name: 'existing', group: 'tag' },
          { name: 'new', group: 'tag' },
        ],
      },
    ]);
  });
});

it('updates only selected instances and compares both group and name', () => {
  const target = { group: 'Outcome', name: 'Won' };
  const other = [
    { group: 'Decision', name: 'Won' },
    { group: 'Outcome', name: 'Other' },
  ];
  const scene = { actionName: 'Scrum', startTime: 1, endTime: 2, memo: '' };
  const timeline = [
    { ...scene, id: 'a', labels: [other[0], target, other[1], target] },
    { ...scene, id: 'b', labels: other },
    { ...scene, id: 'c', labels: [target] },
  ];
  const removed = applyLabelsToTimelineSelection(
    timeline,
    ['a', 'a', 'b', 'missing'],
    [target],
    'remove',
  );
  expect(removed[0]).toEqual({ ...timeline[0], labels: other });
  expect(removed[1]).toBe(timeline[1]);
  expect(removed[2]).toBe(timeline[2]);
  expect(applyLabelsToTimelineSelection(timeline, [], [target], 'remove')).toBe(
    timeline,
  );
  expect(
    applyLabelsToTimelineSelection(timeline, ['b'], [target], 'remove'),
  ).toBe(timeline);
  expect(applyLabelsToTimelineSelection(timeline, ['c'], [target])).toBe(
    timeline,
  );
  expect(timeline[0].labels).toHaveLength(4);
});

it('matches omitted and empty groups on stored timeline labels without deleting same-named grouped values', () => {
  const existing = { name: 'Won' };
  const grouped = { group: 'Result', name: 'Won' };
  const label = { group: '', name: 'Won' };
  const scene = { actionName: 'Scrum', startTime: 1, endTime: 2, memo: '' };
  const timeline = [
    { ...scene, id: 'a', labels: [existing, grouped] },
    { ...scene, id: 'b', labels: [label] },
  ];
  expect(applyLabelsToTimelineSelection(timeline, ['a'], [label])).toBe(timeline);
  const next = applyLabelsToTimelineSelection(timeline, ['a'], [label], 'remove');
  expect(next[0].labels).toEqual([grouped]);
  expect(next[1]).toBe(timeline[1]);
  expect(timeline[0].labels).toEqual([existing, grouped]);
});
