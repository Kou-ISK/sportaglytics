// @vitest-environment jsdom
import { useRef } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { TimelineWindowSyncPayload } from '../../../../types/ipc/timelineWindow';
import { useTimelineWindowController } from './useTimelineWindowController';
import { useTimelineGlobalShortcuts } from '../../components/Timeline/VisualTimeline/hooks/useTimelineGlobalShortcuts';

const ports = vi.hoisted(() => ({
  sync: (_payload: TimelineWindowSyncPayload): void => {},
  send: vi.fn(),
}));
vi.mock('../gateways/timelineWindowGateway', () => ({
  subscribeTimelineWindowSync: (listener: typeof ports.sync) => {
    ports.sync = listener;
    return () => {};
  },
  subscribeTimelineWindowClock: () => () => {},
  sendTimelineWindowCommand: ports.send,
}));
const ids = ['one', 'two', 'three', 'four'];
const initial: TimelineWindowSyncPayload = {
  documentId: '00000000-0000-4000-8000-000000000001:1',
  syncVersion: 1,
  selectionRequestId: null,
  timeline: ids.map((id) => ({
    id,
    actionName: 'Action',
    startTime: 0,
    endTime: 1,
    memo: '',
  })),
  rows: [{ id: 'row', name: 'Action', color: '#000000' }],
  maxSec: 10,
  currentTime: 0,
  isPlaying: false,
  playbackRate: 1,
  selectedIds: [],
  teamNames: [],
  videoSources: ['synthetic.mp4'],
  hotkeys: [],
  updatedAt: 1,
};
const session = crypto.randomUUID();
const old = {
  session,
  cursor: { token: crypto.randomUUID(), position: 0, total: 3 },
};
const current = {
  session,
  cursor: { token: crypto.randomUUID(), position: 0, total: 5 },
};
function Timeline() {
  const c = useTimelineWindowController();
  const area = useRef<HTMLDivElement>(null);
  useTimelineGlobalShortcuts({
    scrollContainerRef: area,
    selectedIds: [],
    selectedRowIds: ['row'],
    timeline: initial.timeline,
    onSelectionChange: vi.fn(),
    onSeek: vi.fn(),
    labelCursor: c?.labelNavigation?.cursor,
    onLabelStep: c?.onLabelStep,
    onLabelRowTab: c?.onLabelRowTab,
  });
  return (
    <div ref={area}>
      <button
        data-testid="timeline-row-header-row"
        onClick={() =>
          c?.setSelectedTimelineIdList([], { session, rowIds: ['row'] })
        }
      >
        Header
      </button>
      <input />
    </div>
  );
}
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
function setup(cursor = true) {
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  render(<Timeline />);
  act(() =>
    ports.sync({ ...initial, labelNavigation: cursor ? old : { session } }),
  );
  const header = screen.getByText('Header');
  header.focus();
  fireEvent.click(header);
  const request = ports.send.mock.calls.at(-1)![0];
  expect(request.type).toBe('selection-change');
  return {
    header,
    ack: {
      ...initial,
      labelNavigation: current,
      selectionRequestId: request.requestId,
      syncVersion: 3,
    },
  };
}
const steps = () =>
  ports.send.mock.calls.map(([c]) => c).filter((c) => c.type === 'label-step');

it.each([true, false])(
  'retains one Tab until this header selection is confirmed, previous cursor %s',
  (cursor) => {
    const { header, ack } = setup(cursor);
    expect(fireEvent.keyDown(header, { key: 'Tab' })).toBe(false);
    fireEvent.keyDown(header, { key: 'Tab', repeat: true });
    expect(steps()).toEqual([]);
    act(() =>
      ports.sync({
        ...ack,
        syncVersion: 2,
        selectionRequestId: null,
        labelNavigation: old,
      }),
    );
    expect(steps()).toEqual([]);
    act(() => ports.sync(ack));
    act(() => ports.sync({ ...ack, syncVersion: 4 }));
    expect(steps()).toEqual([
      { type: 'label-step', token: current.cursor.token, direction: 1 },
    ]);
  },
);
it.each([
  'focus',
  'timeout',
  'new request',
  'document',
  'session',
  'moved',
  'IME',
])('drops an unconfirmed Tab after %s', (why) => {
  vi.useFakeTimers();
  const { header, ack } = setup();
  fireEvent.keyDown(header, { key: 'Tab', isComposing: why === 'IME' });
  if (why === 'focus') screen.getByRole('textbox').focus();
  if (why === 'timeout') act(() => vi.advanceTimersByTime(5000));
  if (why === 'new request') fireEvent.click(header);
  if (why === 'document')
    ack.documentId = initial.documentId.replace(':1', ':2');
  if (why === 'session')
    ack.labelNavigation = { ...current, session: crypto.randomUUID() };
  if (why === 'moved')
    ack.labelNavigation = {
      session,
      cursor: { ...current.cursor, position: 1 },
    };
  act(() => ports.sync(ack));
  expect(steps()).toEqual([]);
});
it('uses the committed token immediately for Shift+Tab', () => {
  const { header, ack } = setup();
  act(() => ports.sync(ack));
  fireEvent.keyDown(header, { key: 'Tab', shiftKey: true });
  expect(steps()).toEqual([
    { type: 'label-step', token: current.cursor.token, direction: -1 },
  ]);
});
