// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useLabelButtonInteractions } from './useLabelButtonInteractions';
import type { ActiveRecordingSession } from './useActiveRecordings';
import type { LabelSelectionsMap } from './useLabelSelections';

it('samples pending fixed-length completion per target, even before the timer render', () => {
  const session: ActiveRecordingSession = {
    teamName: '',
    startTime: 0,
    leadTimeSeconds: 0,
    lagTimeSeconds: 0,
    activateTargets: [],
    activateTargetColors: {},
  };
  const sessions: Record<string, ActiveRecordingSession> = {
    regular: session,
    protected: { ...session, labelGate: 'blocked' },
    clock: {
      ...session,
      automatic: { duration: 3, deadline: 3, extendOnRepeat: false },
    },
  };
  let labels: LabelSelectionsMap = {};
  let time = 2.9;
  const hook = renderHook(() =>
    useLabelButtonInteractions({
      activeMode: 'code',
      hasSelectedTimelineItems: false,
      teamNames: [],
      effectiveLinks: [],
      isSameActionName: (a, b) => a === b,
      resolveRecordingKey: () => undefined,
      getCurrentTime: () => time,
      setActiveRecordings: vi.fn(),
      updateLabelSelections: (fn) => {
        labels = typeof fn === 'function' ? fn(labels) : fn;
      },
      setPrimaryAction: vi.fn(),
      setWarning: vi.fn(),
      completeRecording: vi.fn(),
      activeRecordingsRef: { current: sessions },
      setActiveLabelButtons: vi.fn(),
      getButtonColorByName: () => undefined,
      handleApplyLabel: vi.fn(),
    }),
  );
  const fire = (value: string) =>
    act(() =>
      hook.result.current.handleLabelButtonClick(
        {
          id: 'l',
          type: 'label',
          name: 'Zone',
          labelValue: value,
          x: 0,
          y: 0,
          width: 10,
          height: 10,
        },
        'Zone',
        value,
      ),
    );
  fire('Early');
  time = 3;
  fire('Late');
  expect(labels).toEqual({
    regular: { Zone: 'Late' },
    clock: { Zone: 'Early' },
  });
});

it('uses the same clock and eligibility for each scoped apply-and-stop', () => {
  const session: ActiveRecordingSession = {
    teamName: '',
    startTime: 1,
    leadTimeSeconds: 0,
    lagTimeSeconds: 0,
    activateTargets: [],
    activateTargetColors: {},
  };
  const sessions = {
    first: session,
    second: session,
    refused: { ...session, labelGate: 'blocked' as const },
    expired: {
      ...session,
      automatic: { duration: 3, deadline: 4, extendOnRepeat: false },
    },
  };
  const complete = vi.fn();
  let labels: LabelSelectionsMap = {};
  let time: number | null = null;
  const hook = renderHook(() =>
    useLabelButtonInteractions({
      activeMode: 'code',
      hasSelectedTimelineItems: false,
      teamNames: [],
      effectiveLinks: Object.keys(sessions).map((id) => ({
        from: 'Result',
        fromId: 'label',
        type: 'deactivate',
        to: id,
        toId: id,
      })),
      linkedActions: {
        getActiveRecordingKeyById: (id) => id,
        startLinkedAction: vi.fn(),
      },
      isSameActionName: (a, b) => a === b,
      resolveRecordingKey: () => undefined,
      getCurrentTime: () => time,
      setActiveRecordings: vi.fn(),
      updateLabelSelections: (fn) => {
        labels = typeof fn === 'function' ? fn(labels) : fn;
      },
      setPrimaryAction: vi.fn(),
      setWarning: vi.fn(),
      completeRecording: complete,
      activeRecordingsRef: { current: sessions },
      setActiveLabelButtons: vi.fn(),
      getButtonColorByName: () => undefined,
      handleApplyLabel: vi.fn(),
    }),
  );
  const press = () =>
    act(() =>
      hook.result.current.handleLabelButtonClick(
        {
          type: 'label',
          name: 'Result',
          id: 'label',
          labelTargetMode: 'linked',
          labelValue: 'Won',
          x: 0,
          y: 0,
          width: 100,
          height: 50,
        },
        'Result',
        'Won',
      ),
    );
  press();
  expect(labels).toEqual({});
  expect(complete).not.toHaveBeenCalled();
  time = 4;
  press();
  expect(labels).toEqual({
    first: { Result: 'Won' },
    second: { Result: 'Won' },
  });
  expect(complete.mock.calls).toEqual([
    ['first', { Result: 'Won' }, 4],
    ['second', { Result: 'Won' }, 4],
  ]);
});
