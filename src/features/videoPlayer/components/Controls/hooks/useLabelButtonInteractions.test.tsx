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
