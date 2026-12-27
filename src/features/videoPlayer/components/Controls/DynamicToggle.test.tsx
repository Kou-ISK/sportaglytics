// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, cleanup } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { useCodeWindowRecordingKeys } from '../../app/useCodeWindowRecordingKeys';
import type { CodeWindowLayout } from '../../../../types/settings/coreTypes';
import { CustomCodeLayout } from './CustomCodeLayout';
import { resolveRecordingLayout } from './domain/nativeRecordingEdges';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './gateways/codeWindowRuntimeFileGateway';
import { pressDynamicSwitch } from './domain/dynamicSwitches';
import { changeSwitch } from '../../../../shared/codeWindowScript/toggleEdges';
import type { ActiveRecordingSession } from './hooks/useActiveRecordings';

afterEach(cleanup);
import { choice, documentLayout } from './dynamicToggle.fixture';
function session(buttonId: string, scope = 'own'): ActiveRecordingSession {
  return {
    source: { scope, buttonId },
    teamName: '',
    startTime: 1,
    leadTimeSeconds: 0,
    lagTimeSeconds: 0,
    activateTargets: [],
    activateTargetColors: {},
  };
}
function restore(layout: CodeWindowLayout) {
  const file: unknown = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(layout)),
  );
  if (!isCodeWindowFilePayload(file)) throw Error('reopen');
  return file.layout;
}
it('routes a click and a saved key through the displayed choice after reopening without persisting held state', () => {
  const layout = restore(documentLayout());
  const original = JSON.stringify(layout);
  const press = vi.fn();
  function Surface({ active }: { active: string[] }) {
    const view = resolveRecordingLayout(layout, active);
    useCodeWindowRecordingKeys(view.layout?.buttons, [], press, false);
    return (
      <CustomCodeLayout
        layout={layout}
        teamContext={{ team1Name: '', team2Name: '' }}
        activeButtonIds={active}
        activeLabelButtons={{}}
        isRecording={false}
        selectedTimelineLabels={[]}
        labelMode={false}
        layoutContainerRef={React.createRef<HTMLDivElement>()}
        onButtonClick={press}
      />
    );
  }
  const { container, rerender } = render(<Surface active={[]} />);
  const cell = (id: string) =>
    container.querySelector<HTMLElement>(
      '[data-code-window-button="' + id + '"]',
    )!;
  const key = () => fireEvent.keyDown(window, { key: 'k', code: 'KeyK' });
  key();
  fireEvent.click(cell('K'));
  expect(press).not.toHaveBeenCalled();
  rerender(<Surface active={['one']} />);
  expect(cell('R').textContent).toContain('Red');
  fireEvent.click(cell('R'));
  expect(press.mock.calls[0][0].id).toBe('R');
  rerender(<Surface active={['one', 'R']} />);
  expect(cell('K').textContent).toContain('Square');
  key();
  expect(press.mock.calls[1][0]).toMatchObject({ id: 'K', name: 'Square' });
  rerender(<Surface active={['one', 'B']} />);
  expect(cell('K').textContent).toContain('Circle');
  expect(JSON.stringify(layout)).toBe(original);
  expect(resolveRecordingLayout(restore(layout)).waiting.has('K')).toBe(true);
});
it('writes on positive transitions only, checks live deadlines, per-instance tracking and ownership', () => {
  const doc = restore(documentLayout());
  const plan = resolveRecordingLayout(doc).dynamic!;
  expect(plan?.switches.size).toBe(3);
  const rows = {
    a: session('one'),
    b: session('two'),
    closed: {
      ...session('two'),
      automatic: { duration: 1, deadline: 2, extendOnRepeat: false },
    },
    foreign: session('one', 'other'),
    blocked: { ...session('two'), labelGate: 'blocked' as const },
  };
  const step = (
    sessions: Record<string, ActiveRecordingSession>,
    id: string,
    held: string[],
  ) => pressDynamicSwitch(plan, id, 'own', 2, sessions, held);
  expect(step({ c: rows.closed, f: rows.foreign }, 'K', ['R'])).toBeUndefined();
  expect(step(rows, 'K', ['R', 'B'])).toBeUndefined();
  const red = step(rows, 'R', [])!;
  const first = step(red, 'K', ['R'])!;
  expect(step(first, 'K', ['R', 'K'])).toBe(first);
  expect(changeSwitch(['R'], 'B', plan.switches.get('B')!.peers)).toEqual([
    'B',
  ]);
  const last = step(step(first, 'K', ['R'])!, 'K', ['B'])!;
  for (const id of ['a', 'b'])
    expect(last[id].trackedLabels?.map((t) => t.name)).toEqual([
      'Red value',
      'Square value',
      'Circle value',
    ]);
  for (const id of ['closed', 'foreign', 'blocked'])
    expect(last[id].trackedLabels).toBeUndefined();
  expect(rows.a.trackedLabels).toBeUndefined();
});
it('rejects unresolved or overlapping selectors, extra commands, circular dependencies and mixed origins', () => {
  for (const fault of [
    'duplicate',
    'unsupported',
    'cycle',
    'noPeers',
    'tracker',
    'mixed',
    'self',
    'unbound',
  ]) {
    const doc = documentLayout();
    const r = doc.buttons[2],
      k = doc.buttons[4];
    if (fault === 'duplicate') doc.buttons[0].scriptIdentifier = 'Two';
    if (fault === 'unsupported') k.scriptSource += '\nPUSH BUTTON UP';
    if (fault === 'cycle')
      r.scriptSource = choice('R', ['Red'], ['K']).scriptSource;
    if (fault === 'noPeers') doc.buttonLinks = [];
    if (fault === 'tracker')
      k.scriptSource = k.scriptSource!.replace('"K0"', '"R0"');
    if (fault === 'mixed') doc.splitByTeam = true;
    if (fault === 'self')
      k.scriptSource = k.scriptSource!.replaceAll('#"K"', '#"One"');
    if (fault === 'unbound')
      r.scriptSource = r.scriptSource!.replaceAll('#"Two"', '#"Missing"');
    const view = resolveRecordingLayout(doc, ['one', 'R']);
    // A malformed, disconnected leaf does not suppress valid sibling switches.
    if (fault === 'unsupported')
      expect([...view.dynamic!.switches.keys()]).toEqual(['R', 'B']);
    else expect(view.dynamic, fault).toBeUndefined();
    expect(view.unavailable.has('K'), fault).toBe(true);
  }
});
