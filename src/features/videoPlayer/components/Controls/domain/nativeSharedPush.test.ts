import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { isCodeWindowFilePayload } from '../gateways/codeWindowRuntimeFileGateway';
import { resolveRecordingLayout } from './nativeRecordingEdges';

const bytes = Buffer.from(
  readFileSync(
    'electron/src/sportscodeWindow/push-switch.synthetic.b64',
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

it('restores a shared start, alternate start and shared stop by saved identity', () => {
  const { layout, key } = draft();
  const original = JSON.stringify(layout);
  const view = resolveRecordingLayout(layout);
  expect([...view.unavailable]).toEqual([]);
  expect([...view.nativeIssues]).toEqual([]);
  const id = (k: string) => key(k).id;
  expect(view.recordingRoutes?.size).toBe(3);
  for (const [source, effect, opposing] of [
    ['u', 'activate', ['g']], ['g', 'deactivate', ['u', 'i']],
  ] as const) {
    expect(view.recordingRoutes?.get(id(source))).toMatchObject({
      effect, targetId: id('k'), additionalTargetIds: [id('l')],
      opposingIds: opposing.map(id),
    });
  }
  expect(view.recordingRoutes?.get(id('i'))).toEqual({
    source: 'code', effect: 'activate', targetId: id('k'), opposingIds: [id('g')],
  });
  expect(view.statuses.get(id('o'))).toMatchObject({
    status: 'resolved', effects: { activationRules: [{
      label: { group: 'Check', name: 'Together', trackingId: 'j1' },
      requires: [{ buttonId: id('k') }, { byName: true, buttonId: id('l') }],
    }, {
      label: { group: 'Route', name: 'Begin / Finish', trackingId: 'j2' },
      requires: [{ buttonId: id('k') }, { byName: true, buttonId: id('l') }],
    }] },
  });
  expect(view.output.get(id('x'))).toBe('0');
  expect(resolveRecordingLayout(layout, [id('k')]).output.get(id('x'))).toBe('1');
  expect(JSON.stringify(layout)).toEqual(original);
});

it('will not bind a shared receiver to an unsafe trigger, even indirectly', () => {
  for (const fault of ['linked', 'cycle', 'name', 'unknown', 'incomplete']) {
    const { layout, key } = draft();
    if (fault === 'linked') layout.nativeDraft!.links.push({
      from: key('i').nativeOrigin!.ref, to: key('x').nativeOrigin!.ref,
      ref: 1001, kind: 1, unresolved: false,
    });
    if (fault === 'cycle') key('i').scriptSource = 'IF (BUTTON #"lane" STATE=1, PUSH BUTTON DOWN)';
    if (fault === 'name') key('i').name = key('l').name;
    if (fault === 'unknown') key('i').scriptSource = 'UNKNOWN';
    if (fault === 'incomplete') layout.nativeDraft!.omittedLinkFields.push('unknown');
    const view = resolveRecordingLayout(layout);
    for (const k of ['u', 'g', 'i', 'k', 'l']) expect(view.recordingRoutes?.has(key(k).id), fault).not.toBe(true);
    for (const k of ['l', 'k', 'o', 'x']) expect(view.unavailable.has(key(k).id), fault).toBe(true);
  }
});

it('rejects an entire program on unresolved, duplicated or conflicting conditions', () => {
  for (const line of [
    'IF (BUTTON "Begin" STATE=1, PUSH BUTTON UP)', 'IF (BUTTON #"absent" STATE=1, PUSH BUTTON UP)',
    'IF (BUTTON #"observe_1" STATE=0, PUSH BUTTON DOWN)', 'UNKNOWN',
    'IF (BUTTON "Observe" STATE=1,PUSH BUTTON UP WITH DELAY 2)',
  ]) {
    const { layout, key } = draft();
    key('k').scriptSource += '\n' + line;
    const view = resolveRecordingLayout(layout);
    for (const k of ['k', 'o', 'x']) expect(view.unavailable.has(key(k).id), line).toBe(true);
    expect(view.recordingRoutes?.has(key('i').id)).not.toBe(true);
    expect(view.recordingRoutes?.get(key('u').id)).toMatchObject({ targetId: key('l').id });
  }
});

it('rebinds composed labels after saving a new input name and refuses a broken reference as a whole', () => {
  const {layout, key} = draft();
  key('u').name = 'New entry';
  key('l').scriptSource = key('l').scriptSource!.replace('"Begin"', '"New entry"');
  const reloaded = JSON.parse(JSON.stringify(layout));
  const active = [key('k').id, key('l').id, key('o').id];
  const view = resolveRecordingLayout(reloaded, active);
  expect(view.statuses.get(key('o').id)).toMatchObject({
    status: 'resolved', effects: {
      presentation: {output: 'New entry / Finish'},
      activationRules: [
        {label: {name: 'Together'}}, {label: {name:'New entry / Finish'}},
      ],
    },
  });
  key('o').scriptSource = key('o').scriptSource!.replace('entry_1','entry1');
  const blocked = resolveRecordingLayout(layout, active);
  expect(blocked.unavailable.has(key('o').id)).toBe(true);
  expect(blocked.statuses.get(key('o').id)).toMatchObject({status:'blocked'});
  expect(blocked.recordingRoutes?.get(key('u').id)).toMatchObject({effect:'activate'});
});
