// @vitest-environment jsdom
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { isTimelineWindowCommand } from '../../../../types/ipc/timelineWindow';
import { normalizeAppSettings } from '../../../../types/settings/normalizers';
import type { TimelineData } from '../../../../types/timeline/core';
import { useInstanceReview } from './useInstanceReview';
import { markReviewClip } from './useReviewFlags';
import { ReviewFlagBar } from '../components/ReviewFlagBar';
import { searchTimeline } from '../../components/Timeline/VisualTimeline/review/timelineReviewSearch';
import {
  mergeTimelineItems,
  splitTimelineItem,
} from '../../shared/timelineRangeEditing';
import {
  parseTimelineDocument,
  serializeTimelineDocument,
} from '../utils/timelineDocument';

const one = {
  id: 'one',
  startTime: 2,
  endTime: 4,
  actionName: 'Scene',
  memo: 'Keep',
  labels: [{ name: 'Other' }],
};
const two = { ...one, id: 'two', startTime: 4, endTime: 5 };
const prefs = {
  enabled: true,
  flags: [
    { name: 'Second look', key: 'Shift+J' },
    { name: 'Send' },
    { name: 'Blocked', key: 'K' },
  ],
};
const seek = vi.fn();
const setPlaying = vi.fn();
function Player({
  clock,
  owner = 'one',
  editable = true,
  local = true,
}: {
  clock: number;
  owner?: string;
  editable?: boolean;
  local?: boolean;
}) {
  const [timeline, setTimeline] = useState<TimelineData[]>([one, two]);
  const review = useInstanceReview({
    documentId: owner,
    revision: 1,
    clock,
    playing: true,
    seek,
    setPlaying,
  });
  return (
    <>
      <input />
      <button
        onClick={() =>
          review.start(local ? [two, one] : [{ ...two }, { ...one }], timeline)
        }
      >
        Play
      </button>
      {review.active && (
        <ReviewFlagBar
          prefs={prefs}
          currentClip={review.currentClip}
          editable={() => editable}
          timeline={timeline}
          setTimeline={setTimeline}
          reserved={[{ id: 'codewindow-1', label: 'Tag', key: 'K' }]}
        />
      )}
      <pre data-testid="stored">{JSON.stringify(timeline)}</pre>
    </>
  );
}
const stored = (): TimelineData[] =>
  JSON.parse(screen.getByTestId('stored').textContent ?? '[]');
const press = (overrides: KeyboardEventInit = {}) =>
  fireEvent.keyDown(window, {
    key: 'J',
    code: 'KeyJ',
    shiftKey: true,
    ...overrides,
  });
afterEach(cleanup);
it('marks the displayed movie instance in review order only, respecting typing, repeats and coding keys', () => {
  const { rerender } = render(<Player clock={2} />);
  fireEvent.click(screen.getByText('Play'));
  press();
  expect(stored()).toEqual([one, two]);
  rerender(<Player clock={4.4} />);
  fireEvent.keyDown(screen.getByRole('textbox'), {
    key: 'J',
    code: 'KeyJ',
    shiftKey: true,
  });
  press({ isComposing: true });
  press({ repeat: true });
  press({ key: 'k', code: 'KeyK', shiftKey: false });
  expect(stored()).toEqual([one, two]);
  press();
  press();
  expect(stored()).toEqual([one, { ...two, reviewFlags: ['Second look'] }]);
  rerender(<Player clock={5} />);
  press();
  rerender(<Player clock={2.4} />);
  fireEvent.click(screen.getByRole('button', { name: /Send/ }));
  expect(stored()).toEqual([
    { ...one, reviewFlags: ['Send'] },
    { ...two, reviewFlags: ['Second look'] },
  ]);
  rerender(<Player clock={2.4} owner="other" />);
  press();
  expect(stored()[0].reviewFlags).toEqual(['Send']);
});
it('keeps unscoped, other timeline and read-only review results unmodified', () => {
  const { rerender } = render(<Player clock={4.2} local={false} />);
  fireEvent.click(screen.getByText('Play'));
  press();
  rerender(<Player clock={4.2} editable={false} />);
  fireEvent.click(screen.getByText('Play'));
  press();
  expect(stored()).toEqual([one, two]);
});
it('handles unrelated edits, stale clips, multiple marks, split, merge, recall and disk round trips', () => {
  const marked = markReviewClip([one, two], two, 'Second look');
  const first = markReviewClip(marked, one, 'Send');
  expect(markReviewClip(first, { ...one, startTime: 1 }, 'No')).toBe(first);
  expect(markReviewClip([one, one], one, 'No')).toEqual([one, one]);
  expect(markReviewClip(first, one, 'Send', true)[0].reviewFlags).toEqual([]);
  const { timeline } = parseTimelineDocument(
    serializeTimelineDocument(first, []),
  );
  expect(timeline).toEqual(first);
  expect(searchTimeline(timeline, 'flag:second look')).toEqual([marked[1]]);
  expect(searchTimeline(timeline, 'flag:')).toEqual(first);
  expect(searchTimeline(timeline, 'flag:Other')).toEqual([]);
  const merged = mergeTimelineItems(timeline, ['one', 'two']);
  expect(merged[0].reviewFlags).toEqual(['Send', 'Second look']);
  expect(splitTimelineItem(merged, 'one', 3, 'split')[1].reviewFlags).toEqual(
    merged[0].reviewFlags,
  );
  expect(() =>
    parseTimelineDocument(JSON.stringify([{ ...one, reviewFlags: [1] }])),
  ).toThrow();
});
it('keeps valid preferences and rejects malformed settings and unscoped strip messages', () => {
  expect(normalizeAppSettings({ reviewFlags: prefs }).reviewFlags).toEqual(
    prefs,
  );
  expect(
    normalizeAppSettings({
      reviewFlags: { enabled: true, flags: [{ name: 'Bad', key: 'Space' }] },
    }).reviewFlags,
  ).toBeUndefined();
  const strip = { type: 'strip-contents', ids: ['one'] };
  expect(isTimelineWindowCommand(strip)).toBe(false);
  expect(
    isTimelineWindowCommand({
      ...strip,
      documentId: '00000000-0000-4000-8000-000000000001:1',
    }),
  ).toBe(true);
  expect(
    isTimelineWindowCommand({
      type: 'bulk-update-items',
      ids: ['one'],
      updates: { reviewFlags: [] },
    }),
  ).toBe(false);
});
