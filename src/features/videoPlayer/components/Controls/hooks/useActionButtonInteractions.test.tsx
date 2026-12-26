/* @vitest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useRef } from 'react';
import { useActionButtonInteractions } from './useActionButtonInteractions';
import { useActiveRecordings } from './useActiveRecordings';

it('A stops B only when A starts; stopping A preserves a restarted B', () => {
  const completed = vi.fn();
  const { result } = renderHook(() => {
    const recordings = useActiveRecordings([]);
    const { handleActionClick } = useActionButtonInteractions({
      ...recordings,
      activeMode: 'code',
      effectiveLinks: [{ from: 'A', to: 'B', type: 'deactivate' }],
      getCurrentTime: () => 10,
      updateLabelSelections: vi.fn(),
      setWarning: vi.fn(),
      completeRecording: (name) => {
        completed(name);
        recordings.setActiveRecordings((previous) => {
          const next = { ...previous };
          delete next[name];
          return next;
        });
      },
      recentActionsRef: useRef<string[]>([]),
      getButtonColorByName: () => undefined,
    });
    return {
      active: Object.keys(recordings.activeRecordings),
      click: (action: string) =>
        handleActionClick('Team', {
          action,
          types: [],
          results: [],
          groups: [],
        }),
    };
  });
  act(() => result.current.click('B'));
  act(() => result.current.click('A'));
  expect(completed.mock.calls).toEqual([['B']]);
  act(() => result.current.click('B'));
  expect(result.current.active).toEqual(['A', 'B']);
  act(() => result.current.click('A'));
  expect(completed.mock.calls).toEqual([['B'], ['A']]);
  expect(result.current.active).toEqual(['B']);
});

it.each(['exclusive', 'deactivate'] as const)(
  'stops %s by button identity at a shared time and never closes the same name in another window',
  (type) => {
    const completed = vi.fn();
    let now = 1;
    const { result, rerender } = renderHook(
      ({ scope }) => {
        const recordings = useActiveRecordings([]);
        const { handleActionClick } = useActionButtonInteractions({
          ...recordings,
          canvasScope: scope,
          activeMode: 'code',
          effectiveLinks: [
            { fromId: 'b', toId: 'a', from: 'B', to: 'A', type },
          ],
          getCurrentTime: () => now,
          updateLabelSelections: vi.fn(),
          setWarning: vi.fn(),
          completeRecording: (name, _labels, end) => {
            completed(name, end);
            recordings.setActiveRecordings((previous) => {
              const next = { ...previous };
              delete next[name];
              return next;
            });
          },
          recentActionsRef: useRef<string[]>([]),
          getButtonColorByName: () => undefined,
        });
        return {
          active: recordings.activeRecordings,
          press: (id: string, name: string) =>
            handleActionClick(
              '',
              { action: name, types: [], results: [], groups: [] },
              name,
              undefined,
              id,
            ),
        };
      },
      { initialProps: { scope: 'one' } },
    );
    act(() => result.current.press('a', 'A before rename'));
    now = 2.125;
    act(() => result.current.press('b', 'B'));
    expect(completed.mock.calls).toEqual([['A before rename', now]]);
    expect(result.current.active.B.startTime).toBe(now);
    now = 4.625;
    if (type === 'deactivate') act(() => result.current.press('b', 'B'));
    act(() => result.current.press('a', 'A'));
    expect(completed.mock.calls.at(-1)).toEqual([
      'B',
      type === 'exclusive' ? now : undefined,
    ]);
    rerender({ scope: 'two' });
    act(() => result.current.press('b', 'B'));
    expect(Object.keys(result.current.active)).toEqual(['A', 'B']);
    expect(completed).toHaveBeenCalledTimes(2);
  },
);

it('samples a timed writer only on start, never on extension, even after a new peer opens', () => {
  let now = 1;
  const { result } = renderHook(() => {
    const recordings = useActiveRecordings([]);
    const { handleActionClick } = useActionButtonInteractions({
      ...recordings, canvasScope: 'current', isImportedButton: () => true,
      activeMode: 'code', effectiveLinks: [], getCurrentTime: () => now,
      updateLabelSelections: vi.fn(), setWarning: vi.fn(), completeRecording: vi.fn(),
      recentActionsRef: useRef<string[]>([]), getButtonColorByName: () => undefined,
    });
    return {
      rows: recordings.activeRecordings,
      press: (action: string) => handleActionClick('', { action, types: [], results: [] },
        action, undefined, action, 0, 3, 'single-click', true, undefined, undefined,
        action === 'tag' ? [{ label: { group: 'Source', name: 'Tag', trackingId: 't' } }] : undefined),
    };
  });
  act(() => result.current.press('tag'));
  now = 2;
  act(() => result.current.press('later'));
  now = 3;
  act(() => result.current.press('tag'));
  expect(result.current.rows.tag.automatic?.deadline).toBe(6);
  expect(result.current.rows.tag.trackedLabels).toHaveLength(1);
  expect(result.current.rows.later.trackedLabels).toBeUndefined();
});
