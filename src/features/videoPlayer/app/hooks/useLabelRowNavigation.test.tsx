// @vitest-environment jsdom
import { useState } from 'react';
import { act, renderHook } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { isLabelNavigation, isLabelStep, isLabelRows } from '../../../../types/ipc/labelNavigation';
import { isTimelineWindowCommand } from '../../../../types/ipc/timelineWindow';
import { isCodingPanelWindowCommand } from '../../../../types/ipc/codingPanelWindow';
import { labelCandidates, useLabelRowNavigation } from './useLabelRowNavigation';

const rows = ['B', 'A', 'Excluded'].map(name => ({ id: name, name, color: '#339900' }));
const item = (id: string, actionName: string, startTime: number) =>
  ({ id, actionName, startTime, endTime: startTime + 2, labels: [], memo: id });
const timeline = [item('a', 'A', 4), item('old', 'A', 2), item('b', 'B', 4),
  item('x', 'Excluded', 5), item('last', 'A', 8)];
const rowIds = ['A', 'B'];

it('avoids ambiguous row names, missing rows and duplicate item identities', () => {
  expect(labelCandidates([...rows, { ...rows[0], id: 'extra' }], timeline, rowIds)).toEqual([]);
  expect(labelCandidates(rows, timeline, ['missing'])).toEqual([]);
  expect(labelCandidates(rows, [...timeline, item('a', 'Excluded', 7)], rowIds)).toEqual([]);
  expect(labelCandidates(rows, timeline, rowIds).map(i => i.id)).toEqual(['old','b','a','last']);
  expect(timeline.map(i => i.id)).toEqual(['a','old','b','x','last']);
});

function setup() {
  let owner = 'one';
  let edit = true;
  const seek = vi.fn();
  const props = { session: 'window', currentTime: 3 };
  const { result, rerender } = renderHook(({ session, currentTime }) => {
    const [selectedIds, select] = useState<string[]>([]);
    return useLabelRowNavigation({ session, currentTime, selectedIds, select, seek, rows, timeline,
      canEditTimeline: () => edit, getDocumentId: () => owner });
  }, { initialProps: props });
  const pick = () => act(() => result.current.pick({ session: result.current.navigation!.session, rowIds }));
  const cursor = () => result.current.navigation?.cursor;
  const step = (direction: 1 | -1, token = cursor()!.token) =>
    act(() => result.current.step({ type: 'label-step', direction, token }));
  pick();
  return { result, pick, cursor, step, seek, props, rerender,
    change: () => { owner = 'two'; }, lock: () => { edit = false; } };
}

it('selects across interleaved rows from the playhead without wrapping or replaying stale steps', () => {
  const { cursor, step, seek, rerender, props } = setup();
  expect(cursor()).toMatchObject({ position: 0, total: 4 });
  const token = cursor()!.token;
  step(1);
  expect(cursor()?.itemId).toBe('b');
  step(1, token);
  expect(cursor()?.itemId).toBe('b');
  rerender({ ...props, currentTime: 9 });
  step(1);
  expect(cursor()?.itemId).toBe('a');
  step(1);
  expect(cursor()?.itemId).toBe('last');
  step(1);
  step(-1);
  expect(cursor()?.itemId).toBe('a');
  expect(seek.mock.calls).toEqual([[4], [4], [8], [4]]);
});

it('starts backwards, drops stale requests after document changes, exit and lock', () => {
  const { result, cursor, step, seek, change, lock, rerender, props } = setup();
  step(-1);
  step(-1);
  expect(cursor()?.itemId).toBe('old');
  lock();
  step(1);
  change();
  step(1);
  rerender(props);
  expect(cursor()).toBeUndefined();
  rerender({ ...props, session: '' });
  expect(result.current.navigation).toBeUndefined();
  expect(seek.mock.calls).toEqual([[2]]);
});

it('ends traversal on manual selection and does not revive it after mode switches', () => {
  const { result, cursor, pick, rerender, props, change, step, seek } = setup();
  const session = result.current.navigation!.session;
  act(() => result.current.pick());
  expect(cursor()).toBeUndefined();
  pick();
  rerender({ ...props, session: 'another' });
  act(() => result.current.pick({ session, rowIds }));
  expect(cursor()).toBeUndefined();
  pick();
  change();
  step(-1);
  expect(seek).not.toHaveBeenCalled();
});

it('validates both command boundaries and rejects simultaneous row and instance requests', () => {
  const session = crypto.randomUUID();
  const token = crypto.randomUUID();
  const command = { type: 'selection-change', documentId: session + ':0',
    requestId: token, ids: [], labelRows: { session, rowIds } };
  expect(isTimelineWindowCommand(command)).toBe(true);
  expect(isTimelineWindowCommand({ ...command, ids: ['a'] })).toBe(false);
  expect(isLabelRows({ session, rowIds: ['A', 'A'] })).toBe(false);
  for (const guard of [isLabelStep, isTimelineWindowCommand, isCodingPanelWindowCommand]) {
    expect(guard({ type: 'label-step', token, direction: -1 })).toBe(true);
    expect(guard({ type: 'label-step', token, direction: 0 })).toBe(false);
    expect(guard({ type: 'label-step', token: 'bad', direction: 1 })).toBe(false);
  }
  expect(isLabelNavigation({ session, cursor: { token, position: 1, total: 2 } })).toBe(false);
  expect(isLabelNavigation({ session, cursor: { token, position: 1, total: 2, itemId: 'b' } })).toBe(true);
});
