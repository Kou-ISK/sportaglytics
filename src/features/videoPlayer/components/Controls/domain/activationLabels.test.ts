import { expect, it } from 'vitest';
import type { ActiveRecordingSession } from '../hooks/useActiveRecordings';
import { applyActivationLabels } from './activationLabels';

const plain = { group: '', name: 'Flag', trackingId: 'a' };
const gated = { group: 'Result', name: 'Made', trackingId: 'b' };
const requires = { buttonId: 'ref', identifier: 'event' };
const rules = [{ label: plain }, { label: gated, requires }];
function session(buttonId: string, scope = 'current'): ActiveRecordingSession {
  return {
    source: { scope, buttonId }, teamName: '', startTime: 1, leadTimeSeconds: 0,
    lagTimeSeconds: 0, activateTargets: [], activateTargetColors: {},
  };
}

it('uses only the opening snapshot in this document and preserves the first value for each ID', () => {
  const marker = session('marker');
  const old = { ...plain, name: 'Previous' };
  const other = session('ref', 'elsewhere');
  const local = session('local');
  const ended = { ...session('old'), automatic: { duration: 2, deadline: 3, extendOnRepeat: false } };
  const imported = (id: string) => id !== 'local';
  const initial = { marker, other, local, ended };
  const first = applyActivationLabels(initial, 'current', 3, rules, imported);
  expect(first.marker.trackedLabels).toEqual([plain]);
  expect(marker.trackedLabels).toBeUndefined();
  const existing = { ...session('ref'), trackedLabels: [old] };
  const second = applyActivationLabels({ ...initial, existing }, 'current', 4, rules, imported);
  expect(second.existing.trackedLabels).toEqual([old, gated]);
  expect(second.marker.trackedLabels).toEqual([plain, gated]);
  expect(second.other).toBe(other);
  expect(second.local).toBe(local);
  expect(second.ended).toBe(ended);
  const third = applyActivationLabels({ ...initial, existing: ended }, 'current', 5, rules, imported);
  expect(third.marker.trackedLabels).toEqual([plain]);
});

it('allows an ordinary unlabelled interval when no guarded condition matches', () => {
  const initial = { marker: session('marker') };
  expect(applyActivationLabels(initial, 'current', 3, [rules[1]], () => true)).toBe(initial);
});
