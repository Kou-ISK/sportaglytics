import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { isCodeWindowFilePayload } from '../gateways/codeWindowRuntimeFileGateway';
import { resolveRecordingLayout } from './nativeRecordingEdges';

function source() {
  const bytes = Buffer.from(
    readFileSync(
      'electron/src/sportscodeWindow/push-clock.synthetic.b64',
      'utf8',
    ),
    'base64',
  );
  const copy: unknown = JSON.parse(
    JSON.stringify(makeNativeDraft(bytes, 'Synthetic')),
  );
  if (!isCodeWindowFilePayload(copy)) throw Error('Invalid working copy');
  const layout = copy.layout;
  const find = (id: string) =>
    layout.buttons.find((b) => b.scriptIdentifier === id)!;
  return { layout, find };
}

it('compiles the whole ordered path by ID, including the manual suffix, after reopen', () => {
  const { layout, find } = source();
  layout.buttons.reverse();
  const before = JSON.stringify(layout);
  const routes = resolveRecordingLayout(layout).recordingRoutes!;
  const steps = ['step1', 'step2', 'last'].map((id, i) => ({
    targetId: find(id).id,
    seconds: i < 2 ? 1 : 0,
    down: true,
  }));
  for (const [index, source] of ['begin', 'step1', 'step2'].entries())
    expect(routes.get(find(source).id)).toEqual({
      source: 'code',
      effect: 'sequence',
      steps: steps.slice(index),
    });
  expect(routes.get(find('A').id)).toMatchObject({
    steps: [{ targetId: find('stopMe').id, seconds: 3, down: false }],
  });
  expect(JSON.stringify(layout)).toBe(before);
  expect(layout.nativeDraft?.links).toEqual([]);
});

it('leaves cycles, branches with uncertain ordering, and unusable intermediate controls inert', () => {
  for (const fault of [
    'cycle',
    'self',
    'repeated',
    'up',
    'raw',
    'time',
    'mixed',
    'unread',
    'alias',
  ]) {
    const { layout, find } = source();
    const x = find('step1'),
      y = find('step2'),
      z = find('last');
    if (fault === 'cycle')
      find('begin').scriptSource =
        'IF (BUTTON #"last" STATE=1, PUSH BUTTON DOWN)';
    if (fault === 'self')
      x.scriptSource = x.scriptSource!.replace('begin', 'step1');
    if (fault === 'repeated') z.name = x.name;
    if (fault === 'up') z.scriptSource = z.scriptSource!.replace('DOWN', 'UP');
    if (fault === 'raw')
      layout.nativeDraft!.links.push({
        ref: 881,
        kind: 1,
        from: y.nativeOrigin!.ref,
        to: z.nativeOrigin!.ref,
        unresolved: false,
      });
    if (fault === 'time')
      y.nativeOrigin!.sourceTiming = {
        customLeadEnabled: true,
        customLeadSeconds: 0,
        lagEnabled: true,
        lagReactive: false,
        lagSeconds: 4,
      };
    if (fault === 'mixed') find('stopMe').scriptSource = x.scriptSource;
    if (fault === 'unread')
      layout.nativeDraft!.omittedScriptFields.push('unknown');
    if (fault === 'alias') z.scriptIdentifier = x.scriptIdentifier;
    const view = resolveRecordingLayout(layout);
    for (const button of [x, y, z]) {
      expect(view.unavailable.has(button.id), fault).toBe(true);
      expect(view.recordingRoutes?.has(button.id), fault).not.toBe(true);
    }
    expect(view.recordingRoutes?.has(find('begin').id), fault).not.toBe(true);
  }
});

it('rejects partial, computed, unbounded and ambiguous delay values', () => {
  for (const bad of [
    '',
    '0',
    '1.5',
    '-3',
    '2 + 1',
    '86401',
    '1e3',
    '1)\nEXIT',
    '"1"',
    '$n',
    '3;',
  ]) {
    const { layout, find } = source();
    find('stopMe').scriptSource =
      'IF (BUTTON #"A" STATE=1,PUSH BUTTON UP WITH DELAY ' + bad + ')';
    const view = resolveRecordingLayout(layout);
    expect(view.unavailable.has(find('stopMe').id), bad).toBe(true);
    expect(view.recordingRoutes?.has(find('A').id), bad).not.toBe(true);
  }
});
