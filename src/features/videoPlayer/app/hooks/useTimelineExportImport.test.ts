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

function setup() {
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
