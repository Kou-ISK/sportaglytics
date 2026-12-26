// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useTimelineExportImport } from './useTimelineExportImport';

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('../../../../contexts/NotificationContext', () => ({
  useNotification: () => notify,
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  Reflect.deleteProperty(window, 'electronAPI');
});

const source = JSON.stringify({
  timeline: {
    rows: [
      {
        name: 'Review',
        instances: [
          {
            uniqueId: 'same',
            startTime: 1,
            endTime: 3,
            notes: 'Original',
            labels: [{ name: 'Left' }, { name: 'Left', group: 'Zone' }],
          },
        ],
      },
    ],
  },
});

function setup(
  collection?: import('../../../../shared/timeline/timelineCollection').TimelineCollection,
) {
  let dispatch!: () => Promise<void>;
  const read = vi.fn(async () => source);
  Object.defineProperty(window, 'electronAPI', {
    configurable: true,
    value: {
      onImportTimeline: (fn: typeof dispatch) => {
        dispatch = fn;
        return () => {};
      },
      openFileDialog: async () => 'review.SCTimeline',
      readTextFile: read,
    },
  });
  const params = {
    collection,
    timeline: [],
    rows: [],
    getDocumentId: () => 'one',
    canEditTimeline: () => true,
    setTimeline: vi.fn(),
  };
  const hook = renderHook(useTimelineExportImport, { initialProps: params });
  return { dispatch, read, params, ...hook };
}

it('applies an import to the unchanged editable document, retaining both label groups', async () => {
  const { dispatch, params } = setup();
  await dispatch();
  expect(params.setTimeline).toHaveBeenCalledWith([
    {
      id: 'same',
      actionName: 'Review',
      startTime: 1,
      endTime: 3,
      memo: 'Original',
      labels: [{ name: 'Left' }, { name: 'Left', group: 'Zone' }],
    },
  ]);
  expect(notify.success).toHaveBeenCalledOnce();
});

it.each(['switch', 'edit', 'readonly', 'close'])(
  'cancels a pending import on %s',
  async (mode) => {
    const { dispatch, params, read, rerender, unmount } = setup();
    read.mockImplementationOnce(async () => {
      if (mode === 'close') unmount();
      else if (mode === 'switch')
        rerender({ ...params, getDocumentId: () => 'two' });
      else if (mode === 'edit') rerender({ ...params, timeline: [] });
      else rerender({ ...params, canEditTimeline: () => false });
      return source;
    });
    await dispatch();
    expect(read).toHaveBeenCalledOnce();
    expect(params.setTimeline).not.toHaveBeenCalled();
    expect(notify.success).not.toHaveBeenCalled();
  },
);

function duplicatedSource() {
  const clip = {
    id: 'same',
    actionName: 'Other',
    startTime: 3,
    endTime: 4,
    memo: 'hidden',
  };
  return {
    version: 3 as const,
    active: 'Review',
    timelines: [
      {
        name: 'Review',
        document: { version: 2 as const, rows: [], instances: [] },
      },
      {
        name: 'Other',
        document: { version: 2 as const, rows: [], instances: [clip] },
      },
    ],
  };
}

it('scopes imported IDs only on collision, and keeps the hidden timeline intact', async () => {
  const collection = duplicatedSource();
  const snapshot = structuredClone(collection);
  const { dispatch, params, read } = setup(collection);
  const doc = JSON.parse(source);
  const list = doc.timeline.rows[0].instances;
  list.push({ ...list[0], uniqueId: 'unused' });
  read.mockResolvedValue(JSON.stringify(doc));
  await dispatch();
  const [a, b] = params.setTimeline.mock.calls[0][0];
  expect(a.id).toBe('st-multi:["Review","same"]');
  expect(b.id).toBe('unused');
  expect(collection).toEqual(snapshot);
  list[0].uniqueId = a.id;
  read.mockResolvedValue(JSON.stringify(doc));
  await dispatch();
  expect(params.setTimeline.mock.calls[1][0]).toEqual([a, b]);
});

it('does not replace a timeline if the scoped ID would also collide', async () => {
  const collection = duplicatedSource();
  const other = collection.timelines[1].document.instances;
  other.push({ ...other[0], id: 'st-multi:["Review","same"]' });
  const { dispatch, params } = setup(collection);
  await dispatch();
  expect(params.setTimeline).not.toHaveBeenCalled();
  expect(notify.error).toHaveBeenCalled();
});
