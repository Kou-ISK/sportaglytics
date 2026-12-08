import { describe, expect, it } from 'vitest';
import type { TimelineData } from '../../types/timeline/core';
import { createMomentumDataFactory } from './momentum';

const possession = (id: string, actionName: string): TimelineData => ({
  id,
  actionName,
  startTime: 10,
  endTime: 15,
  memo: '',
});

describe('possession attribution', () => {
  it('does not turn an unnamed row or an empty team into possession for a side', () => {
    const create = createMomentumDataFactory([
      possession('neutral', 'ポゼッション'),
      possession('unrelated', 'Defensive Lineout ポゼッション'),
    ]);
    expect(create('', '')).toEqual([]);
    expect(create('North Shore', 'Shore')).toEqual([]);
  });

  it('preserves both named sides and does not confuse multiword names', () => {
    const create = createMomentumDataFactory([
      possession('away', 'North Shore ポゼッション'),
      possession('home', 'Shore ポゼッション'),
      possession('neutral', 'ポゼッション'),
    ]);
    expect(
      create('Shore', 'North Shore').map(({ entryId, teamName, value }) => ({
        entryId,
        teamName,
        value,
      })),
    ).toEqual([
      { entryId: 'away', teamName: 'North Shore', value: 5 },
      { entryId: 'home', teamName: 'Shore', value: -5 },
    ]);
  });
});
