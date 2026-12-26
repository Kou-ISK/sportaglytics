import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { isCodeWindowFilePayload } from '../gateways/codeWindowRuntimeFileGateway';
import { resolveRecordingLayout } from './nativeRecordingEdges';

const bytes = Buffer.from(readFileSync(
  'electron/src/sportscodeWindow/push-timing.synthetic.b64', 'utf8',
), 'base64');

function reopened() {
  const copy: unknown = JSON.parse(JSON.stringify(makeNativeDraft(bytes, 'Synthetic')));
  if (!isCodeWindowFilePayload(copy)) throw Error('invalid working file');
  const { layout } = copy;
  const button = (id: string) => layout.buttons.find(b => b.scriptIdentifier === id)!;
  return { layout, button };
}

it('binds a timed ID despite an identical title and combines independent label slots', () => {
  const { layout, button } = reopened();
  const saved = JSON.stringify(layout);
  const id = (key: string) => button(key).id;
  const view = resolveRecordingLayout(layout);
  expect([...view.unavailable]).toEqual([]);
  expect(view.recordingRoutes?.get(id('event_1'))).toEqual({
    source: 'code', effect: 'activate-label', targetId: id('phase'),
  });
  expect(view.recordingRoutes?.has(id('different'))).toBe(false);
  expect(view.recordingRoutes?.get(id('set_2'))).toEqual({
    source: 'code', effect: 'activate-label', targetId: id('result'),
    additionalTargetIds: [id('note'), id('extra')],
  });
  expect(view.recordingRoutes?.get(id('gain_1'))).toMatchObject({
    effect: 'deactivate', targetId: id('owner'),
  });
  expect(JSON.stringify(layout)).toBe(saved);
});

it('does not pick a same-title peer when the ID reference is changed to a name', () => {
  const { layout, button } = reopened();
  button('phase').scriptSource = 'IF (BUTTON "A PK" STATE=1, PUSH BUTTON DOWN)';
  const view = resolveRecordingLayout(layout);
  for (const id of ['event_1', 'different'])
    expect(view.recordingRoutes?.has(button(id).id)).toBe(false);
  expect(view.unavailable.has(button('phase').id)).toBe(true);
});

it.each(['timing', 'duplicate', 'order', 'absent', 'opaque', 'mixed'])(
  'blocks the affected group without disabling unrelated controls for %s', (fault) => {
    const { layout, button } = reopened();
    const source = button('set_2');
    const label = button('extra');
    if (fault === 'timing') delete source.nativeOrigin!.sourceTiming!.lagReactive;
    if (fault === 'duplicate') label.name = button('note').name;
    if (fault === 'order') label.nativeOrigin!.applyLabelBeforeDeactivations = true;
    if (fault === 'absent') delete label.nativeOrigin!.secondaryName;
    if (fault === 'opaque') layout.nativeDraft!.links.push({
      from: source.nativeOrigin!.ref, to: label.nativeOrigin!.ref,
      ref: 1001, kind: 1, unresolved: false,
    });
    if (fault === 'mixed') button('different').scriptSource = label.scriptSource;
    const view = resolveRecordingLayout(layout);
    expect(view.recordingRoutes?.has(source.id)).toBe(false);
    expect(view.unavailable.has(label.id)).toBe(true);
    expect(view.recordingRoutes?.has(button('event_1').id)).toBe(true);
  },
);
