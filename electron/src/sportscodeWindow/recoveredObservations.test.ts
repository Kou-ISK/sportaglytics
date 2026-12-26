import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from './nativeDraft';
import { reconcileNativeDraft } from './reconcileNativeDraft';
import { resolveRecordingLayout } from '../../../src/features/videoPlayer/components/Controls/domain/nativeRecordingEdges';
import { isCodeWindowFilePayload } from '../../../src/features/videoPlayer/components/Controls/gateways/codeWindowRuntimeFileGateway';

function legacy(name: string, ...fields: string[]) {
  const bytes = Buffer.from(
    readFileSync(
      'electron/src/sportscodeWindow/' + name + '.synthetic.b64',
      'utf8',
    ),
    'base64',
  );
  const raw = makeNativeDraft(bytes, 'Generated');
  const saved = structuredClone(raw);
  saved.layout.nativeDraft!.omittedButtonFields.push(...fields);
  for (const b of saved.layout.buttons) {
    delete b.nativeOrigin!.shortcut;
    delete b.nativeOrigin!.sourceTiming;
    delete b.nativeOrigin!.appearance;
  }
  const reopen = () => {
    const doc: unknown = JSON.parse(
      JSON.stringify(reconcileNativeDraft(raw.layout, saved)),
    );
    if (!isCodeWindowFilePayload(doc)) throw Error('invalid reopened copy');
    return doc.layout;
  };
  return { raw, saved, reopen };
}

it('recovers the shared start and stop after reopening a pre-shortcut working copy', () => {
  const { raw, saved, reopen } = legacy(
    'push-group',
    'm_hotkey',
    'm_hasCustomLeadTime',
  );
  saved.layout.buttons.reverse();
  saved.layout.buttons[0].x = 45;
  const original = JSON.stringify({ raw, saved });
  expect(resolveRecordingLayout(saved.layout).recordingRoutes?.size ?? 0).toBe(
    0,
  );
  const result = reopen();
  expect(result.buttons[0].x).toBe(45);
  expect(result.nativeDraft!.omittedButtonFields).toEqual([]);
  expect(resolveRecordingLayout(result).recordingRoutes?.size).toBe(3);
  expect(JSON.stringify({ raw, saved })).toBe(original);
});

it('recovers palette inputs on direct reopen without overwriting saved captions or scripts', () => {
  const { saved, reopen } = legacy(
    'writer-data',
    'm_backgroundColor.cw',
    'm_hotkey',
  );
  const [target, first, , , name] = saved.layout.buttons;
  name.name = 'West';
  const status = (layout: typeof saved.layout) =>
    resolveRecordingLayout(layout, [first.id]).statuses.get(target.id);
  expect(status(saved.layout)?.status).not.toBe('resolved');
  const result = reopen();
  expect(result.buttons[0].scriptSource).toBe(target.scriptSource);
  expect(status(result)).toMatchObject({
    status: 'resolved',
    effects: { rename: 'View West!', color: 'rgb(255, 204, 0)' },
  });
});

it.each([
  'foreign',
  'deleted',
  'duplicate',
  'missing',
  'unreadable',
  'conflict',
])('keeps unproven omissions on %s', (fault) => {
  const { raw, saved, reopen } = legacy(
    'writer-data',
    'm_hotkey',
    'm_backgroundColor.cw',
    'unknown',
  );
  if (fault === 'foreign') saved.layout.id = 'other';
  if (fault === 'deleted') saved.layout.buttons.pop();
  if (fault === 'duplicate')
    saved.layout.buttons[1].id = saved.layout.buttons[0].id;
  if (fault === 'missing') saved.layout.buttons[1].id = 'old';
  if (fault === 'unreadable')
    raw.layout.nativeDraft!.omittedButtonFields.push('m_backgroundColor.cw');
  if (fault === 'conflict')
    saved.layout.buttons[5].nativeOrigin!.appearance = {
      fill: { r: 0, g: 0, b: 0, a: 1 },
    };
  if (fault === 'duplicate') {
    expect(reopen).toThrow('invalid reopened copy');
    return;
  }
  const result = reopen();
  expect(result.nativeDraft!.omittedButtonFields).toEqual(
    expect.arrayContaining(['unknown', 'm_backgroundColor.cw']),
  );
  expect(result.buttons[5].nativeOrigin!.appearance).toEqual(
    saved.layout.buttons[5].nativeOrigin!.appearance,
  );
});

it('distinguishes an unassigned label in an older working copy from an unreadable key', () => {
  const { raw, saved, reopen } = legacy('zero-lead', 'm_hotkey');
  const label = saved.layout.buttons[5];
  expect(resolveRecordingLayout(saved.layout).unavailable.has(label.id)).toBe(
    true,
  );
  const result = reopen();
  expect(resolveRecordingLayout(result).unavailable.has(label.id)).toBe(false);
  expect(result.buttons[5].nativeOrigin!.shortcut).toBeUndefined();
  raw.layout.nativeDraft!.omittedButtonFields.push('m_hotkey');
  raw.layout.buttons[5].nativeOrigin!.shortcutReadStatus = 'unreadable';
  expect(resolveRecordingLayout(reopen()).unavailable.has(label.id)).toBe(true);
});

it('preserves false and zero paint without enabling an unclassified link', () => {
  const { raw, saved, reopen } = legacy(
    'zero-lead',
    'm_showHotkey',
    'm_borderWidth',
    'm_hotkey',
  );
  raw.layout.buttons[0].nativeOrigin!.appearance = {
    showHotkey: false,
    borderWidth: 0,
  };
  const [first, second] = raw.layout.buttons.map((b) => b.nativeOrigin!.ref);
  const link = {
    ref: 800,
    from: first,
    to: second,
    kind: 8,
    unresolved: false,
  };
  for (const doc of [raw, saved]) doc.layout.nativeDraft!.links.push(link);
  const result = reopen();
  expect(result.buttons[0].nativeOrigin!.appearance).toEqual({
    showHotkey: false,
    borderWidth: 0,
  });
  expect(result.nativeDraft!.links).toEqual([link]);
  const view = resolveRecordingLayout(result);
  expect(view.unavailable.has(result.buttons[0].id)).toBe(true);
  expect(view.unavailable.has(result.buttons[1].id)).toBe(true);
});
