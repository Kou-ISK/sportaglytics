/* @vitest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { CodeWindowButton } from '../../../../../types/settings/coreTypes';
import type { EffectiveLink } from '../effectiveLinks';
import { useActiveRecordings } from './useActiveRecordings';
import { useCodePanelInteractions } from './useCodePanelInteractions';
import { useLabelSelections } from './useLabelSelections';
import { useRecordingCompletion } from './useRecordingCompletion';

const code = (id: string, name: string): CodeWindowButton => ({
  id, name, type: 'action', x: 0, y: 0, width: 100, height: 32,
});

const start = code('start', 'Source');
const timer = code('timer', 'Target');

function scenario(
  effectiveLinks: EffectiveLink[] = [],
  buttons = [start, timer],
) {
  let now = 4;
  const saved = vi.fn();
  const { result, rerender } = renderHook(
    ({ scope }) => {
      const recording = useActiveRecordings([]);
      const labels = useLabelSelections();
      const recentActionsRef = useRef<string[]>([]);
      const getCurrentTime = () => now;
      const completeRecording = useRecordingCompletion({
        ...recording,
        ...labels,
        recentActionsRef,
        getCurrentTime,
        getCodingDuration: () => 30,
        addTimelineData: saved,
      });
      const panel = useCodePanelInteractions({
        ...recording,
        ...labels,
        activeMode: 'code',
        activeActions: [],
        teamNames: [],
        teamContext: { team1Name: '', team2Name: '' },
        selectedIds: [],
        customLayout: {
          id: 'window',
          name: 'Window',
          canvasWidth: 400,
          canvasHeight: 300,
          buttons,
        },
        canvasScope: scope,
        effectiveLinks,
        getCurrentTime,
        completeRecording,
        recentActionsRef,
        setWarning: vi.fn(),
        setActiveLabelButtons: vi.fn(),
      });
      return { ...panel, active: recording.activeRecordings };
    },
    { initialProps: { scope: 'first' } },
  );
  return {
    active: () => result.current.active,
    intervals: () => saved.mock.calls.map((call) => call.slice(0, 3)),
    scope: (scope: string) => rerender({ scope }),
    press: (time: number, button: CodeWindowButton) => {
      now = time;
      act(() => result.current.handleCustomButtonClick(button));
    },
    edge: (
      time: number,
      source: 'code' | 'action-toggle',
      from: string,
      effect: 'activate' | 'deactivate',
      to = timer.id,
    ) => {
      now = time;
      act(() => result.current.handleRecordingLink(source, from, to, effect));
    },
  };
}

// Semantic fixtures for the separate connections in Hudl's timer example.
// They never imply an archive kind, script evaluation or toggle state machine.
describe('one resolved Code Window edge at a time', () => {
  it('starts a second code that survives the original code closing', () => {
    const run = scenario();
    run.press(4, start);
    run.edge(4, 'code', start.id, 'activate');
    run.press(5, start);
    expect(run.intervals()).toEqual([['Source', 4, 5]]);
    expect(run.active().Target.source?.buttonId).toBe(timer.id);
    run.press(7, timer);
    expect(run.intervals()).toEqual([['Source', 4, 5], ['Target', 4, 7]]);
  });

  it('an activation from Toggle #1 starts only the target, once', () => {
    const run = scenario();
    run.press(1, timer);
    run.press(2, timer);
    run.edge(4, 'action-toggle', 'control-1', 'activate');
    run.edge(5, 'action-toggle', 'control-1', 'activate');
    run.press(7, timer);
    expect(run.intervals()).toEqual([['Target', 1, 2], ['Target', 4, 7]]);
  });

  it('a stop from Toggle #2 cannot close a same-name recording by another ID or scope', () => {
    const other = code('other', timer.name);
    const run = scenario([], [timer, other]);
    run.press(1, other);
    run.edge(1.5, 'action-toggle', 'control-2', 'deactivate');
    expect(run.intervals()).toEqual([]);
    run.press(2, other);
    run.press(4, timer);
    run.scope('second');
    run.edge(6, 'action-toggle', 'control-2', 'deactivate');
    expect(run.intervals()).toEqual([['Target', 1, 2]]);
    run.scope('first');
    run.edge(7, 'action-toggle', 'control-2', 'deactivate');
    run.edge(8, 'action-toggle', 'control-2', 'deactivate');
    expect(run.intervals()).toEqual([['Target', 1, 2], ['Target', 4, 7]]);
  });

  it('shares the exact click time at both exclusive boundaries', () => {
    const run = scenario([{
      type: 'exclusive', fromId: start.id, from: start.name,
      toId: timer.id, to: timer.name,
    }]);
    run.press(4, start);
    run.press(5.125, timer);
    run.press(6.625, start);
    run.press(7, start);
    expect(run.intervals()).toEqual([
      ['Source', 4, 5.125], ['Target', 5.125, 6.625], ['Source', 6.625, 7],
    ]);
  });

  it('never derives an archive link from same-name application settings', () => {
    const imported: CodeWindowButton = {
      ...start, nativeOrigin: { ref: 4, kind: 0, role: 'code' },
    };
    const run = scenario([
      { type: 'activate', from: imported.name, to: 'Unexpected' },
      { type: 'deactivate', from: imported.name, to: timer.name },
    ], [imported, timer]);
    run.press(1, timer);
    run.press(4, imported);
    run.press(5, imported);
    run.press(7, timer);
    expect(run.intervals()).toEqual([['Source', 4, 5], ['Target', 1, 7]]);
  });

  it('does not route an imported label through a local stop setting', () => {
    const label: CodeWindowButton = {
      ...code('label', 'Group'),
      type: 'label',
      labelValue: 'Selected',
      nativeOrigin: { ref: 3, kind: 1, role: 'label', secondaryName: 'Group' },
    };
    const run = scenario([
      { type: 'deactivate', from: label.name, to: timer.name },
    ], [label, timer]);
    run.press(4, timer);
    run.press(5, label);
    expect(run.intervals()).toEqual([]);
    run.press(7, timer);
    expect(run.intervals()).toEqual([['Target', 4, 7]]);
  });

  it('keeps button ownership and start time when a local label reactivates a code', () => {
    const label: CodeWindowButton = {
      ...code('label', 'Group'), type: 'label', labelValue: 'Selected',
    };
    const run = scenario([{
      type: 'activate', fromId: label.id, from: label.name,
      toId: timer.id, to: timer.name,
    }], [label, timer]);
    run.press(4, label);
    run.press(5, label);
    expect(run.active().Target.source?.buttonId).toBe(timer.id);
    run.press(7, timer);
    expect(run.intervals()).toEqual([['Target', 4, 7]]);
  });

  it('does not use a same-name fallback for a label stop edge', () => {
    const label: CodeWindowButton = {
      ...code('label', 'Group'), type: 'label', labelValue: 'Selected',
    };
    const other = code('other', timer.name);
    const run = scenario([{
      type: 'deactivate', fromId: label.id, from: label.name,
      toId: timer.id, to: timer.name,
    }], [label, timer, other]);
    run.press(4, other);
    run.press(5, label);
    expect(run.intervals()).toEqual([]);
    run.press(7, other);
    expect(run.intervals()).toEqual([['Target', 4, 7]]);
  });

  it('rejects an unclassified source, self-links and missing destinations', () => {
    const unknown: CodeWindowButton = {
      ...start,
      type: 'native',
      nativeOrigin: { ref: 8, kind: 999, role: 'unsupported' },
    };
    const run = scenario([], [unknown, timer]);
    run.edge(4, 'action-toggle', unknown.id, 'activate');
    run.edge(5, 'code', timer.id, 'activate');
    run.edge(6, 'action-toggle', 'control-1', 'activate', 'missing');
    expect(run.active()).toEqual({});
    expect(run.intervals()).toEqual([]);
  });
});
