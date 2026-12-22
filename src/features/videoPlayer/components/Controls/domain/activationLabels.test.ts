import { expect, it } from 'vitest';
import type { ActiveRecordingSession } from '../hooks/useActiveRecordings';
import { applyActivationLabels } from './activationLabels';

const plain = { group: '', name: 'Flag', trackingId: 'a' };
const gated = { group: 'Result', name: 'Made', trackingId: 'b' };
const requires = [{ buttonId: 'ref', identifier: 'event', recording: true }];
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

it('uses the event clock at a fixed deadline for every guard and target, never an old canvas', () => {
  const clock = { ...session('ref'), automatic: { duration: 2, deadline: 3, extendOnRepeat: false } };
  const old = session('ref', 'previous');
  const marker = session('marker');
  const track = session('track');
  const one = { buttonId: 'track', identifier: 'track', recording: true };
  const guarded = [
    { label: gated, requires: [one, ...requires] },
    { label: plain, requires: [{ ...requires[0], recording: false }, one] },
  ];
  for (const time of [2.99, 3, 3.01]) {
    const result = applyActivationLabels({ marker, old, clock, track }, 'current', time, guarded, () => true);
    const labels = [time < 3 ? gated : plain];
    expect(result.marker.trackedLabels).toEqual(labels);
    expect(result.track.trackedLabels).toEqual(labels);
    expect(result.old).toBe(old);
    expect(result.clock.trackedLabels).toEqual(time < 3 ? labels : undefined);
  }
  expect(applyActivationLabels({ marker, old, clock }, 'current', 2, guarded, () => true).marker).toBe(marker);
});

it('clips both the guard and destination at movie end, without using the review duration for Capture', () => {
  const ref = { ...session('ref'), startTime: 9, automatic: { duration: 3, deadline: 12, extendOnRepeat: false } };
  const marker = session('marker');
  const plan = [rules[1], { label: plain, requires: [{ ...requires[0], recording: false }] }];
  const apply = (time: number, duration?: number) =>
    applyActivationLabels({ ref, marker }, 'current', time, plan, () => true, duration);
  expect(apply(9.999, 10).marker.trackedLabels).toEqual([gated]);
  expect(apply(10, 10).ref).toBe(ref);
  expect(apply(10, 10).marker.trackedLabels).toEqual([plain]);
  expect(apply(10).ref.trackedLabels).toEqual([gated]);
  expect(apply(10).marker.trackedLabels).toEqual([gated]);
});

it('keeps the first branch per open interval when the same tracker changes at a deadline', () => {
  const idle = { ...gated, name: 'Idle' };
  const plan = [{ label:gated, requires }, { label:idle, requires:[{...requires[0],recording:false}] }];
  const clock = { ...session('ref'), automatic:{ duration:2, deadline:3, extendOnRepeat:false } };
  const initial = applyActivationLabels({clock, ongoing:session('code')},'current',2,plan,()=>true);
  const after = applyActivationLabels({...initial,next:session('new')},'current',3,plan,()=>true);
  expect(after.ongoing.trackedLabels).toEqual([gated]);
  expect(after.clock.trackedLabels).toEqual([gated]);
  expect(after.next.trackedLabels).toEqual([idle]);
});

it('keeps a label-blocked code as a condition without letting it receive linked additions', () => {
  const protectedCode: ActiveRecordingSession = {
    ...session('ref'),
    labelGate: 'blocked',
  };
  const result = applyActivationLabels(
    { protectedCode, receiving: session('other') },
    'current',
    2,
    rules,
    () => true,
  );
  expect(result.protectedCode).toBe(protectedCode);
  expect(result.receiving.trackedLabels).toEqual([plain, gated]);
});
