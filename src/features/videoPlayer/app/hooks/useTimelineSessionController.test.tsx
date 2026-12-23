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

it.each([false, true])(
  'orders completion of a second Code in the same tick as history (redo=%s)',
  async (redo) => {
    vi.mocked(readTimelineFile).mockResolvedValue(empty);
    const hook = renderHook(() => useTimelineSessionController());
    await act(async () =>
      hook.result.current.setTimelineFilePath('/synthetic/timeline.json'),
    );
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
        const restored = hook.result.current.performRedo();
        if (restored) hook.result.current.setPersistedTimeline(restored);
      } else undo();
      hook.result.current.addTimelineData('Shared', 4, 7, 'next');
    });
    const expected = redo ? ['second', 'first', 'next'] : ['second', 'next'];
    expect(hook.result.current.timeline.map((s) => s.memo)).toEqual(expected);
    expect(hook.result.current.canRedo).toBe(false);
    await act(async () => vi.advanceTimersByTimeAsync(301));
    const saved = JSON.parse(
      vi.mocked(writeTimelineFile).mock.calls.at(-1)?.[1] ?? '{}',
    );
    expect(saved.instances.map((s: { memo: string }) => s.memo)).toEqual(
      expected,
    );
  },
);

const multi = JSON.stringify({
  version: 3,
  active: 'A',
  timelines: ['A', 'B', 'C'].map((name) => ({
    name,
    document: {
      version: 2,
      rows: [{ id: 'derived-row-2', name: 'Kept', color: '#123456' }],
      instances: [
        {
          id: 'same',
          actionName: 'Kept',
          startTime: 1,
          endTime: 2,
          memo: name,
        },
      ],
    },
  })),
});
it('flushes simultaneous foreground and hidden changes before React commit and keeps the destination on close failure', async () => {
  vi.mocked(readTimelineFile).mockResolvedValue(multi);
  const hook = renderHook(() => useTimelineSessionController());
  await act(async () =>
    hook.result.current.setTimelineFilePath('/match/timeline.json'),
  );
  const targets = hook.result.current.recordingTargets!;
  expect(targets.bind('A')).toBeUndefined();
  expect(targets.bind('unknown')).toBeUndefined();
  const back = targets.bind('B')!;
  const [flush, resume] = vi
    .mocked(registerTimelineCloseHandler)
    .mock.calls.at(-1)!;
  vi.mocked(writeTimelineFile).mockResolvedValueOnce(false);
  await act(async () => {
    hook.result.current.addTimelineData('Both', 2, 4, 'front');
    const id = back.addTimelineData('Both', 3, 5, 'hidden')!;
    expect(back.onApplyLabels([id], [{ group: 'State', name: 'On' }])).toBe(
      true,
    );
    expect(await flush()).toBe(false);
    expect(back.addTimelineData('Lost', 4, 6, '')).toBeUndefined();
    expect(back.move('undo')).toBe(false);
  });
  expect(hook.result.current.persistenceFeedback?.kind).toBe('save-error');
  act(() => resume());
  await act(async () => {
    expect(await flush()).toBe(true);
  });
  const saved = vi.mocked(writeTimelineFile).mock.calls.at(-1)![1];
  const data = JSON.parse(saved);
  expect(data.active).toBe('A');
  expect(data.timelines[2]).toEqual(JSON.parse(multi).timelines[2]);
  const second = data.timelines[1].document;
  expect(second.rows[1].id).not.toEqual(second.rows[0].id);
  expect(data.timelines[0].document.instances[1].memo).toBe('front');
  expect(second.instances).toHaveLength(2);
  expect(second.instances[1]).toMatchObject({
    memo: 'hidden',
    labels: [{ group: 'State', name: 'On' }],
  });
  hook.unmount();
  vi.mocked(readTimelineFile).mockResolvedValue(saved);
  const fresh = renderHook(() => useTimelineSessionController());
  await act(async () =>
    fresh.result.current.setTimelineFilePath('/match/timeline.json'),
  );
  expect(
    fresh.result.current.recordingTargets!.bind('B')!.history.canUndo,
  ).toBe(false);
  await act(async () => fresh.result.current.switchTimeline('B'));
  expect(fresh.result.current.timeline[1]).toMatchObject({
    id: second.instances[1].id,
    memo: 'hidden',
  });
});
it('persists background-only changes, isolates per-target history and retires old bindings synchronously', async () => {
  vi.mocked(readTimelineFile).mockResolvedValue(multi);
  const hook = renderHook(() => useTimelineSessionController());
  await act(async () =>
    hook.result.current.setTimelineFilePath('/match/timeline.json'),
  );
  const targets = hook.result.current.recordingTargets!;
  const b = targets.bind('B')!,
    c = targets.bind('C')!;
  act(() => {
    b.addTimelineData('Alt', 3, 5, 'B1');
    c.addTimelineData('Alt', 4, 6, 'C1');
    b.onApplyLabels(['same'], [{ group: 'Side', name: 'B' }]);
    expect(b.move('undo')).toBe(true);
    expect(c.move('undo')).toBe(true);
    expect(b.move('redo')).toBe(true);
    b.addTimelineData('Alt', 6, 7, 'B2');
    expect(c.move('redo')).toBe(true);
  });
  expect(hook.result.current.canUndo).toBe(false);
  await act(async () => vi.advanceTimersByTimeAsync(301));
  const saved = JSON.parse(vi.mocked(writeTimelineFile).mock.calls.at(-1)![1]);
  expect(
    saved.timelines.map(
      (entry: { document: { instances: { memo: string }[] } }) =>
        entry.document.instances.map((x) => x.memo),
    ),
  ).toEqual([['A'], ['B', 'B1', 'B2'], ['C', 'C1']]);
  expect(
    saved.timelines.map(
      (entry: { document: { instances: { labels?: unknown }[] } }) =>
        entry.document.instances[0].labels,
    ),
  ).toEqual([undefined, [{ group: 'Side', name: 'B' }], undefined]);
  await act(async () => {
    hook.result.current.switchTimeline('C');
    expect(b.addTimelineData('stale', 8, 9, '')).toBeUndefined();
    expect(c.move('undo')).toBe(false);
  });
  expect(hook.result.current.recordingTargets?.bind('B')?.history.canUndo).toBe(
    false,
  );
});

it('promotes only the matching live package once and preserves pending foreground edits with a new empty destination', async () => {
  vi.mocked(readTimelineFile).mockResolvedValue(empty);
  const hook = renderHook(() => useTimelineSessionController());
  await act(async () =>
    hook.result.current.setTimelineFilePath('/capture.stpkg/timeline.json'),
  );
  const session = hook.result.current;
  act(() => {
    session.addTimelineData('Keep', 1, 3, 'before');
    expect(session.prepareCapturePair('/other.stpkg')).toBe(false);
    expect(session.prepareCapturePair('/capture.stpkg')).toBe(true);
    expect(session.prepareCapturePair('/capture.stpkg')).toBe(false);
  });
  expect(hook.result.current.getDocumentId()).toBe(session.getDocumentId());
  expect(hook.result.current.canUndo).toBe(true);
  const back = hook.result.current.recordingTargets!.bind('サブ')!;
  act(() => {
    back.addTimelineData('Keep', 40, 43, 'live');
  });
  await act(async () => vi.advanceTimersByTimeAsync(301));
  const saved = JSON.parse(vi.mocked(writeTimelineFile).mock.calls.at(-1)![1]);
  expect(saved.active).toBe('メイン');
  expect(saved.timelines[0].document.instances[0].memo).toBe('before');
  expect(saved.timelines[1].document.instances[0].memo).toBe('live');
});

it('merges only the new overlap component on the bound timeline and returns the surviving ID', async () => {
  vi.mocked(readTimelineFile).mockResolvedValue(multi);
  const hook = renderHook(() => useTimelineSessionController());
  await act(async () => hook.result.current.setTimelineFilePath('/match/timeline.json'));
  const hidden = hook.result.current.recordingTargets!.bind('B')!;
  const add = hook.result.current.addTimelineData;
  const label = { name: 'Away', group: 'Side' };
  let first: string | undefined;
  act(() => {
    first = add('Row', 2, 5, 'first');
    add('Row', 4, 6, 'second');
    add('Row', 8, 9, 'touching');
    add('Other', 4, 8, 'other');
    add('Row', 20, 25, 'far');
    add('Row', 24, 26, 'far2');
    const peerId = hidden.addTimelineData('Row', 2, 5, 'peer');
    expect(hidden.addTimelineData('Row', 1, 4, '', undefined, undefined, [label], undefined, true)).toBe(peerId);
    expect(add('Row', 5.5, 8, 'third', undefined, undefined, [label], undefined, true)).toBe(first);
  });
  const front = hook.result.current.timeline;
  const priorNote=hook.result.current.bindRecordingNote(front[1].id,'Row');
  const peerNote=hidden.bindRecordingNote(hook.result.current.recordingTargets!.bind('B')!.timeline[1].id,'Row');
  expect(front.map(i => i.memo)).toEqual(['A', 'first\n\nsecond\n\nthird', 'touching', 'other', 'far', 'far2']);
  expect(front[1]).toMatchObject({ id: first, startTime: 2, endTime: 8, labels: [label] });
  const back = () => hook.result.current.recordingTargets!.bind('B')!.timeline;
  expect(back()).toHaveLength(2);
  expect(back()[1]).toMatchObject({ startTime: 1, endTime: 5, memo: 'peer', labels: [label] });
  act(() => { hook.result.current.performUndo(); });
  expect(hook.result.current.timeline).toHaveLength(7);
  expect(priorNote('after undo')).toBe(false);
  expect(back()[1].startTime).toBe(1);
  act(() => { hook.result.current.performRedo(); });
  expect(hook.result.current.timeline).toEqual(front);
  act(() => { hidden.move('undo'); });
  expect(back()[1].startTime).toBe(2);
  expect(peerNote('after undo')).toBe(false);
  act(() => { hidden.move('redo'); });
  expect(back()[1].startTime).toBe(1);
  expect(hook.result.current.timeline).toEqual(front);
});

it('retains an older hidden instance with no memo and can undo the merged recording', async () => {
  vi.mocked(readTimelineFile).mockResolvedValue(multi.replace(',"memo":"B"', ''));
  const hook = renderHook(() => useTimelineSessionController());
  await act(async () => hook.result.current.setTimelineFilePath('/match/timeline.json'));
  const hidden = () => hook.result.current.recordingTargets!.bind('B')!;
  const existing = hidden().timeline;
  expect(existing[0].memo).toBeUndefined();
  act(() => {
    expect(hidden().addTimelineData('Kept', 1.5, 3, 'added', undefined, undefined,
      undefined, undefined, true)).toBe('same');
  });
  expect(hidden().timeline).toHaveLength(1);
  expect(hidden().timeline[0]).toMatchObject({ id: 'same', startTime: 1, endTime: 3, memo: 'added' });
  expect(hook.result.current.timeline[0].memo).toBe('A');
  act(() => { hidden().move('undo'); });
  expect(hidden().timeline).toEqual(existing);
  act(() => { hidden().move('redo'); });
  expect(hidden().timeline[0]).toMatchObject({ id: 'same', endTime: 3, memo: 'added' });
});

it('populates empty rows once, undoes only additions and persists each destination independently', async () => {
  vi.mocked(readTimelineFile).mockResolvedValue(multi);
  const hook = renderHook(() => useTimelineSessionController());
  await act(async () =>
    hook.result.current.setTimelineFilePath('/match/timeline.json'),
  );
  const original = hook.result.current.timelineRows;
  const names = () => hook.result.current.timelineRows.map((r) => r.name);
  act(() => {
    hook.result.current.populateCodeRows([
      'Guard',
      'Guard',
      ' Other ',
      '',
      ...names(),
    ]);
    hook.result.current.populateCodeRows(['Guard']);
    hook.result.current.recordingTargets!.bind('B')!.populateCodeRows!([
      'Hidden',
    ]);
  });
  const after = hook.result.current.timelineRows;
  expect(names()).toEqual([...original.map((r) => r.name), 'Guard', 'Other']);
  act(() => {
    hook.result.current.performUndo();
  });
  expect(hook.result.current.timelineRows).toEqual(original);
  act(() => {
    hook.result.current.performRedo();
  });
  expect(hook.result.current.timelineRows).toEqual(after);
  await act(async () => vi.advanceTimersByTimeAsync(301));
  const saved = JSON.parse(vi.mocked(writeTimelineFile).mock.calls.at(-1)![1]);
  expect(saved.timelines[0].document.rows).toEqual(after);
  expect(saved.timelines[1].document.rows.at(-1).name).toBe('Hidden');
  for (const t of saved.timelines) expect(t.document.instances).toHaveLength(1);
});
