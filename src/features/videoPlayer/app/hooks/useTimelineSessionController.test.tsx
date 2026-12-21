// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useTimelineSessionController } from './useTimelineSessionController';
import { registerTimelineCloseHandler } from '../gateways/timelineCloseGateway';
import {
  readTimelineFile,
  writeTimelineFile,
} from '../gateways/timelineImportExportGateway';
vi.mock('../gateways/timelineCloseGateway', () => ({
  registerTimelineCloseHandler: vi.fn(() => () => undefined),
}));
vi.mock('../gateways/timelineImportExportGateway', () => ({
  readTimelineFile: vi.fn(),
  writeTimelineFile: vi.fn(),
}));
const empty = JSON.stringify({ version: 2, rows: [], instances: [] });
beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(writeTimelineFile).mockResolvedValue(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});
it('blocks coding/history while read fails, then reloads empty and saves only the next valid edit', async () => {
  vi.mocked(readTimelineFile).mockResolvedValue(null);
  const hook = renderHook(() => useTimelineSessionController());
  await act(async () =>
    hook.result.current.setTimelineFilePath('/synthetic/timeline.json'),
  );
  expect(hook.result.current.persistenceFeedback?.kind).toBe('load-error');
  act(() => {
    hook.result.current.addTimelineData('Ghost', 1, 2, 'blocked');
    expect(
      hook.result.current.addTimelineDatas([
        { actionName: 'Bulk ghost', startTime: 1, endTime: 2, memo: '' },
      ]),
    ).toEqual([]);
    hook.result.current.addTimelineRow('Ghost row');
    hook.result.current.performUndo();
    hook.result.current.performRedo();
  });
  expect(hook.result.current.timeline).toEqual([]);
  expect(hook.result.current.canUndo).toBe(false);
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(writeTimelineFile).not.toHaveBeenCalled();
  vi.mocked(readTimelineFile).mockResolvedValue(empty);
  await act(async () => hook.result.current.persistenceFeedback?.onRetry());
  expect(hook.result.current.timeline).toEqual([]);
  act(() => hook.result.current.addTimelineData('Valid', 3, 4, 'only this'));
  await act(async () => vi.advanceTimersByTimeAsync(301));
  const saved = JSON.parse(
    vi.mocked(writeTimelineFile).mock.calls.at(-1)?.[1] ?? '{}',
  );
  expect(
    saved.instances.map((item: { actionName: string }) => item.actionName),
  ).toEqual(['Valid']);
});
it('blocks commands synchronously when a different document starts loading and resets history even for an empty input', async () => {
  vi.mocked(readTimelineFile).mockResolvedValue(empty);
  const hook = renderHook(() => useTimelineSessionController());
  await act(async () =>
    hook.result.current.setTimelineFilePath('/synthetic/first.json'),
  );
  act(() => hook.result.current.addTimelineData('First', 1, 2, ''));
  let release: ((value: string) => void) | undefined;
  vi.mocked(readTimelineFile).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  act(() => {
    hook.result.current.setTimelineFilePath('/synthetic/second.json');
    hook.result.current.addTimelineData('Pending ghost', 1, 2, '');
  });
  await act(async () => release?.(empty));
  expect(hook.result.current.timeline).toEqual([]);
  expect(hook.result.current.canUndo).toBe(false);
  expect(hook.result.current.performUndo()).toBeNull();
});

it.each([true, false])(
  'completes new action rows before same-tick close and keeps them after cancellation (save succeeds: %s)',
  async (saveSucceeds) => {
    const emptyRow = { id: 'keep-empty', name: 'Empty row', color: '#112233' };
    vi.mocked(readTimelineFile).mockResolvedValue(
      JSON.stringify({ version: 2, rows: [emptyRow], instances: [] }),
    );
    const hook = renderHook(() => useTimelineSessionController());
    await act(async () =>
      hook.result.current.setTimelineFilePath('/synthetic/timeline.json'),
    );
    const handlers = vi.mocked(registerTimelineCloseHandler).mock.calls.at(-1);
    if (!handlers) throw new Error('Close handshake was not registered');
    const [flush, resume] = handlers;
    vi.mocked(writeTimelineFile).mockResolvedValueOnce(saveSucceeds);

    await act(async () => {
      hook.result.current.synchronizeTimelineActionColors(
        new Map([['New action', '#123ABC']]),
      );
      hook.result.current.addTimelineData('New action', 3, 4, 'last edit');
      // No React commit or ensureTimelineRows effect may run before this call.
      expect(await flush()).toBe(saveSucceeds);
    });
    expect(writeTimelineFile).toHaveBeenCalledTimes(1);
    const saved = JSON.parse(
      vi.mocked(writeTimelineFile).mock.calls[0]?.[1] ?? '{}',
    );
    expect(saved.instances).toEqual([
      expect.objectContaining({
        actionName: 'New action',
        startTime: 3,
        endTime: 4,
        memo: 'last edit',
      }),
    ]);
    expect(saved.rows).toEqual([
      emptyRow,
      { id: expect.any(String), name: 'New action', color: '#123ABC' },
    ]);

    // A failed save or a different window's cancelled close resumes this owner.
    act(resume);
    expect(hook.result.current.timelineEditable).toBe(true);
    expect(hook.result.current.timelineRows).toEqual(saved.rows);
    const instance = hook.result.current.timeline[0];
    if (!instance) throw new Error('New action was lost during close');
    act(() =>
      hook.result.current.updateMemo(instance.id, 'after cancellation'),
    );
    await act(async () => vi.advanceTimersByTimeAsync(301));
    const resumed = JSON.parse(
      vi.mocked(writeTimelineFile).mock.calls.at(-1)?.[1] ?? '{}',
    );
    expect(resumed.rows).toEqual(saved.rows);
    expect(resumed.instances).toEqual([
      expect.objectContaining({ memo: 'after cancellation' }),
    ]);
  },
);

it('rejects loading-lease callbacks at read completion until the replacement history commits, then supports edit and Undo', async () => {
  const document = (id: string): string =>
    JSON.stringify({
      version: 2,
      rows: [],
      instances: [{ id, actionName: id, startTime: 0, endTime: 1, memo: '' }],
    });
  vi.mocked(readTimelineFile).mockResolvedValueOnce(document('previous'));
  const hook = renderHook(() => useTimelineSessionController());
  await act(async () =>
    hook.result.current.setTimelineFilePath('/synthetic/previous.json'),
  );
  let finishRead: ((text: string) => void) | undefined;
  vi.mocked(readTimelineFile).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishRead = resolve;
      }),
  );
  act(() =>
    hook.result.current.setTimelineFilePath('/synthetic/replacement.json'),
  );
  const loadingDocument = hook.result.current.getDocumentId();
  await act(async () => {
    if (!finishRead) throw new Error('Read not started');
    finishRead(document('replacement'));
    await Promise.resolve();
    expect(hook.result.current.getDocumentId()).not.toBe(loadingDocument);
    expect(hook.result.current.canEditTimeline()).toBe(false);
    hook.result.current.applySelectionRequest(
      loadingDocument,
      '00000000-0000-4000-8000-000000000002',
      ['previous'],
    );
    hook.result.current.addTimelineData('Ghost', 3, 4, '');
    hook.result.current.addTimelineRow('Ghost row');
  });
  expect(hook.result.current.timeline.map((item) => item.id)).toEqual([
    'replacement',
  ]);
  expect(hook.result.current.selectedTimelineIdList).toEqual([]);
  expect(hook.result.current.timelineRows.map((row) => row.name)).toEqual([
    'replacement',
  ]);
  expect(hook.result.current.canEditTimeline()).toBe(true);
  act(() => hook.result.current.addTimelineData('Valid', 3, 4, ''));
  expect(hook.result.current.timeline).toHaveLength(2);
  act(() => {
    const undone = hook.result.current.performUndo();
    if (!undone) throw new Error('Expected one replacement edit to undo');
    hook.result.current.setPersistedTimeline(undone);
  });
  expect(hook.result.current.timeline.map((item) => item.id)).toEqual([
    'replacement',
  ]);
  expect(hook.result.current.canUndo).toBe(false);
});

it('labels the newly returned scene ID before a rerender and rejects a deleted or different document target', async () => {
  vi.mocked(readTimelineFile).mockResolvedValue(empty);
  const hook = renderHook(() => useTimelineSessionController());
  await act(async () =>
    hook.result.current.setTimelineFilePath('/synthetic/one.json'),
  );
  const labels = [{ group: 'Result', name: 'Won' }];
  let first = '',
    second = '';
  act(() => {
    first = hook.result.current.addTimelineData('Scrum', 30, 32, '')!;
    second = hook.result.current.addTimelineData('Scrum', 10, 12, '')!;
    expect(first).not.toBe(second);
    expect(hook.result.current.applyTimelineLabels([second], labels)).toBe(
      true,
    );
    expect(hook.result.current.applyTimelineLabels([second], labels)).toBe(
      true,
    );
  });
  expect(
    hook.result.current.timeline.map((item) => [item.id, item.labels]),
  ).toEqual([
    [first, undefined],
    [second, labels],
  ]);
  act(() => {
    hook.result.current.deleteTimelineDatas([second]);
    expect(hook.result.current.applyTimelineLabels([second], labels)).toBe(
      false,
    );
  });
  await act(async () =>
    hook.result.current.setTimelineFilePath('/synthetic/two.json'),
  );
  act(() =>
    expect(hook.result.current.applyTimelineLabels([first], labels)).toBe(
      false,
    ),
  );
  expect(hook.result.current.timeline).toEqual([]);
});

it.each([false, true])('orders completion of a second Code in the same tick as history (redo=%s)', async redo => {
  vi.mocked(readTimelineFile).mockResolvedValue(empty);
  const hook = renderHook(() => useTimelineSessionController());
  await act(async () => hook.result.current.setTimelineFilePath('/synthetic/timeline.json'));
  act(() => {
    hook.result.current.addTimelineData('Shared', 2, 4, 'second');
    hook.result.current.addTimelineData('Shared', 1, 5, 'first');
  });
  const undo = () => {
    const undone = hook.result.current.performUndo();
    if (undone) hook.result.current.setPersistedTimeline(undone);
  };
  if (redo) act(undo);
  act(() => {
    if (redo) {
      const restored=hook.result.current.performRedo();
      if(restored) hook.result.current.setPersistedTimeline(restored);
    } else undo();
    hook.result.current.addTimelineData('Shared', 4, 7, 'next');
  });
  const expected=redo?['second','first','next']:['second','next'];
  expect(hook.result.current.timeline.map(s=>s.memo)).toEqual(expected);
  expect(hook.result.current.canRedo).toBe(false);
  await act(async () => vi.advanceTimersByTimeAsync(301));
  const saved=JSON.parse(vi.mocked(writeTimelineFile).mock.calls.at(-1)?.[1]??'{}');
  expect(saved.instances.map((s:{memo:string})=>s.memo)).toEqual(expected);
});
