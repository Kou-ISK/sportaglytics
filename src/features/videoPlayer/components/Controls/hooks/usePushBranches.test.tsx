// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import type { ActiveRecordingSession } from './useActiveRecordings';
import { usePushSequence } from './usePushSequence';

afterEach(cleanup);

function setup(capture = false, fractional = false) {
  const bytes = Buffer.from(readFileSync('electron/src/sportscodeWindow/push-fork.synthetic.b64', 'utf8'), 'base64');
  const { layout } = makeNativeDraft(bytes, 'Synthetic');
  if (fractional) {
    const early = layout.buttons.find(b => b.name === 'Early')!;
    early.scriptSource = early.scriptSource!.replace(/delay\s+2\b/i, 'DELAY 1.5');
  }
  const { recordingRoutes, unavailable, waiting } = resolveRecordingLayout(layout);
  const rows: Record<string, ActiveRecordingSession> = {};
  const sessions = { current: rows };
  const id = (key: string) => layout.buttons.find(b => b.scriptIdentifier === key)!.id;
  expect([...unavailable]).toEqual([id('mark')]);
  expect([...waiting]).toEqual([id('mark')]);
  expect(resolveRecordingLayout(layout, [id('angle')]).unavailable.size).toBe(0);
  const row = (key: string) => layout.buttons.find(b => b.id === key)!.name;
  let counter = 0;
  function open(name: string, at: number) {
    rows[name] = {
      startTime: at, teamName: '', leadTimeSeconds: 0, lagTimeSeconds: 0,
      activateTargets: [], activateTargetColors: {},
      liveNote: { id: String(++counter), text: '' },
    };
  }
  const closed = vi.fn((name: string, _patch?: Record<string, string>, _at?: number) => {
    delete rows[name];
  });
  const warn = vi.fn();
  const { result, rerender } = renderHook((current: number) => usePushSequence({
    clock: { current, revision: 1, layout, capture, usable: true },
    scope: 'scope', sessions, keyOf: key => rows[row(key)] && row(key),
    resolve: key => ({ name: row(key), button: layout.buttons.find(b => b.id === key)! }),
    unavailable, currentTime: () => current, complete: closed, warn,
    start: (...args) => open(args[2]!, args[9]!.time),
  }), { initialProps: 5 });
  function fire(key: string) {
    const route = recordingRoutes?.get(id(key));
    if (route?.effect !== 'sequence') throw Error(key);
    act(() => {
      result.current.interrupt(id(key));
      result.current.press(id(key), route);
    });
  }
  return { rows, open, closed, fire, advance: rerender, interrupt: (key: string) => result.current.interrupt(id(key)) };
}

it('anchors equal, immediate and nested deadlines to their own parent on a late frame', () => {
  const { rows, fire, advance } = setup();
  fire('entry');
  expect(Object.keys(rows).sort()).toEqual(['Open review', 'Wide']);
  advance(11);
  expect(Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.startTime]))).toEqual({
    'Open review': 5, Wide: 5, Segment: 6, Phase: 6, Detail: 7,
  });
});

it.each(['phase','angle','wide'])('isolates manual interruption of %s and retains the unaffected branch', key => {
  const { rows, fire, advance, interrupt } = setup();
  fire('entry');
  interrupt(key);
  advance(8);
  expect(!!rows.Phase).toBe(key !== 'phase');
  expect(!!rows.Detail).toBe(key === 'wide');
  expect(!!rows.Segment).toBe(key !== 'wide');
});

it('stopping an intermediate code cancels only that subtree, even across manual reactivation', () => {
  const { rows, fire, advance, closed } = setup();
  fire('entry');
  advance(5.1);
  fire('wide');
  advance(5.6);
  fire('wide');
  advance(6.1);
  expect(rows.Segment).toBeUndefined();
  expect(rows.Phase.startTime).toBe(6);
  advance(7.2);
  expect(rows.Detail.startTime).toBe(7);
  expect(rows.Segment.startTime).toBe(6.6);
  expect(closed).toHaveBeenCalledWith('Wide', undefined, 5.1);
});

it('never propagates through a target which was already open before the root started', () => {
  const { rows, open, fire, advance } = setup();
  open('Phase', 1);
  fire('entry');
  advance(8);
  expect(rows.Phase.startTime).toBe(1);
  expect(rows.Detail).toBeUndefined();
  expect(rows.Segment.startTime).toBe(6);
});

it.each(['restart', 'missing', 'intact'])('tracks each delayed stop independently on %s', condition => {
  const { rows, open, fire, advance, closed } = setup();
  if (condition !== 'missing') open('Early', 1);
  open('Late', 1);
  fire('exit');
  if (condition !== 'intact') open('Early', 6);
  advance(10);
  if (condition === 'intact') {
    expect(closed.mock.calls.map(c => [c[0], c[2]])).toEqual([['Early', 7], ['Late', 8]]);
  } else {
    expect(closed).toHaveBeenCalledTimes(1);
    expect(rows.Early.startTime).toBe(6);
  }
  expect(closed).toHaveBeenCalledWith('Late', undefined, 8);
});

it.each(['seek', 'reverse', 'root', 'capture'])('isolates branch clocks on %s', reason => {
  const { rows, fire, advance } = setup(reason === 'capture');
  fire('entry');
  if (reason === 'seek' || reason === 'capture')
    act(() => { window.dispatchEvent(new CustomEvent('video-seek-start')); });
  if (reason === 'reverse') advance(4);
  if (reason === 'root') {
    advance(5.2);
    fire('entry');
  }
  advance(9);
  expect(!!rows.Detail).toBe(reason === 'capture');
  expect(!!rows.Segment).toBe(reason === 'capture');
  expect(!!rows.Phase).toBe(reason === 'capture');
  expect(rows.Wide.startTime).toBe(5);
});

it('recovering display metadata alone cannot newly authorize legacy PUSH', () => {
  const bytes = Buffer.from(
    readFileSync('electron/src/sportscodeWindow/push-fork.synthetic.b64', 'utf8'),
    'base64',
  );
  const { layout } = makeNativeDraft(bytes, 'Generated');
  expect(resolveRecordingLayout(layout).recordingRoutes?.size).toBeGreaterThan(0);
  layout.nativeDraft!.omittedButtonFields.push('m_showOutput');
  const previous = resolveRecordingLayout(layout).recordingRoutes?.size ?? 0;
  expect(previous).toBe(0);
  layout.nativeDraft!.omittedButtonFields.pop();
  layout.buttons[0].nativeOrigin!.appearance = { showOutput: false };
  expect(resolveRecordingLayout(layout).recordingRoutes?.size ?? 0).toBe(previous);
});

it.each([false, true])('applies a fractional stop only at its deadline (capture %s)', capture => {
  const { rows, open, fire, advance, closed } = setup(capture, true);
  open('Early', 1);
  open('Late', 1);
  fire('exit');
  advance(6.499);
  expect(closed).not.toHaveBeenCalled();
  advance(6.7);
  expect(closed.mock.calls).toEqual([['Early', undefined, 6.5]]);
  expect(rows.Late.startTime).toBe(1);
  advance(9);
  expect(closed.mock.calls.map(c => [c[0], c[2]])).toEqual([['Early', 6.5], ['Late', 8]]);
});
