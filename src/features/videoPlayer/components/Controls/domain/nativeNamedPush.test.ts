import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { isCodeWindowFilePayload } from '../gateways/codeWindowRuntimeFileGateway';
import { resolveRecordingLayout } from './nativeRecordingEdges';

const bytes = Buffer.from(
  readFileSync(
    'electron/src/sportscodeWindow/push-name.synthetic.b64',
    'utf8',
  ),
  'base64',
);

function draft() {
  const saved = JSON.stringify(makeNativeDraft(bytes, 'Synthetic'));
  const copy: unknown = JSON.parse(saved);
  if (!isCodeWindowFilePayload(copy)) throw Error('invalid working file');
  const layout = copy.layout;
  const key = (k: string) =>
    layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === k)!;
  return { layout, key };
}

it('uses the authored name without an ID, binding routes and guards to stable button IDs', () => {
  const { layout, key } = draft();
  expect(key('u').scriptIdentifier).toBeUndefined();
  layout.buttons.reverse();
  const original = JSON.stringify(layout);
  const off = resolveRecordingLayout(layout);
  expect([...off.nativeIssues]).toEqual([]);
  expect([...off.unavailable]).toEqual([]);
  for (const [trigger, receiver, effect] of [
    ['u', 'k', 'activate'], ['g', 'i', 'deactivate'], ['b', 'd', 'activate-label'],
  ]) expect(off.recordingRoutes?.get(key(trigger).id)).toEqual({
    source: 'code', effect, targetId: key(receiver).id,
  });
  expect(off.statuses.get(key('o').id)).toEqual({
    status: 'resolved', effects: { activationRules: [{
      label: { group: 'Phase', name: 'In play', trackingId: 't1' },
      requires: [{ byName: true, buttonId: key('u').id, identifier: 'Open phase', recording: true }],
    }] },
  });
  const on = resolveRecordingLayout(layout, [key('k').id, key('o').id]);
  for (const k of ['l', 'x']) {
    expect(off.layout?.buttons.find(b => b.id === key(k).id)?.showScriptOutput).toBe(true);
    expect(key(k).showScriptOutput).toBeUndefined();
    expect(off.output.get(key(k).id)).toBe('0');
    expect(on.output.get(key(k).id)).toBe('1');
  }
  expect(JSON.stringify(layout)).toEqual(original);
});

it('unifies mixed names and IDs before grouping, rejecting conflicting effects', () => {
  const { layout, key } = draft();
  key('u').scriptIdentifier = 'begin';
  key('i').scriptSource = 'IF (BUTTON #"begin" STATE = 1, PUSH BUTTON DOWN)';
  expect(resolveRecordingLayout(layout).recordingRoutes?.get(key('u').id)).toMatchObject({
    targetId: key('k').id, additionalTargetIds: [key('i').id],
  });
  key('i').scriptSource = key('i').scriptSource!.replace('DOWN', 'UP');
  const view = resolveRecordingLayout(layout);
  expect(view.recordingRoutes?.has(key('u').id)).not.toBe(true);
  for (const receiver of ['k', 'i']) expect(view.unavailable.has(key(receiver).id)).toBe(true);
});

it('keeps named chains bounded and rejects name cycles even without script identifiers', () => {
  const { layout, key } = draft();
  delete key('k').scriptIdentifier;
  key('i').scriptSource = 'IF (BUTTON "Pursuit" STATE = 1, PUSH BUTTON DOWN WITH DELAY 2)';
  expect(resolveRecordingLayout(layout).recordingRoutes?.get(key('u').id)).toMatchObject({
    effect: 'sequence', steps: [
      { targetId: key('k').id, down: true, seconds: 0 },
      { targetId: key('i').id, down: true, seconds: 2 },
    ],
  });
  key('u').scriptSource = 'IF (BUTTON "Previous" STATE=1, PUSH BUTTON DOWN)';
  const view = resolveRecordingLayout(layout);
  for (const k of ['k', 'u', 'i']) expect(view.recordingRoutes?.has(key(k).id)).not.toBe(true);
});

it('rejects missing, duplicated, linked or scripted sources without blocking unrelated actions', () => {
  for (const fault of ['duplicate', 'missing', 'script', 'link', 'id']) {
    const { layout, key } = draft();
    if (fault === 'duplicate') key('l').name = key('u').name;
    if (fault === 'missing') key('u').name = 'Other';
    if (fault === 'script') key('u').scriptSource = 'UNKNOWN';
    if (fault === 'id') key('u').scriptIdentifier = key('i').scriptIdentifier;
    if (fault === 'link') layout.nativeDraft!.links.push({
      from: key('u').nativeOrigin!.ref, to: key('l').nativeOrigin!.ref,
      ref: 1001, kind: 1, unresolved: false,
    });
    const view = resolveRecordingLayout(layout);
    expect(view.recordingRoutes?.has(key('u').id), fault).not.toBe(true);
    for (const k of ['k', 'o']) expect(view.unavailable.has(key(k).id), fault).toBe(true);
    expect(view.recordingRoutes?.get(key('b').id)?.effect).toEqual('activate-label');
  }
});

it('never substitutes a name for an ID, shows stale values or runs a partial command', () => {
  const { layout, key } = draft();
  key('u').scriptIdentifier = 'Open';
  key('k').scriptSource = 'IF (BUTTON "Open" STATE=1, PUSH BUTTON DOWN)';
  key('o').scriptSource = key('o').scriptSource!.replace('"Open phase"', '#"written"');
  key('l').scriptSource = 'SHOW BUTTON "Open" STATE';
  key('x').scriptSource += '\nUNKNOWN';
  const view = resolveRecordingLayout(layout, [key('u').id]);
  for (const k of ['k', 'o', 'l', 'x']) expect(view.unavailable.has(key(k).id)).toBe(true);
  expect(view.output.size).toBe(0);
  key('l').scriptSource = 'SHOW BUTTON #"Open" STATE';
  expect(resolveRecordingLayout(layout, [key('u').id]).output.get(key('l').id)).toBe('1');
});
