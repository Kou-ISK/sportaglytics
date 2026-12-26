import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { isNativeButtonOrigin } from '../../../src/types/settings/nativeDraft';
import { makeNativeDraft } from './nativeDraft';
import { reconcileNativeDraft } from './reconcileNativeDraft';

const raw = Buffer.from(
  readFileSync(join(__dirname, 'movie-observations.synthetic.b64'), 'utf8'),
  'base64',
);

it('retains integer observations, distinguishing missing, boolean and indirect fields without role inference', () => {
  const original = Buffer.from(raw);
  const { layout } = makeNativeDraft(raw, 'Synthetic');
  const origins = layout.buttons.map((b) => b.nativeOrigin!);
  expect(origins.map((o) => o.actionTypeRaw)).toEqual([
    0,
    1,
    undefined,
    0,
    'unreadable',
    'unreadable',
    42,
    undefined,
    1,
    0,
  ]);
  expect(
    origins.every((o) => isNativeButtonOrigin(o) && o.role === 'unsupported'),
  ).toBe(true);
  for (const invalid of [-1, Number.MAX_SAFE_INTEGER + 1, true, '1', 0.5, null])
    expect(
      isNativeButtonOrigin({ ...origins[0], actionTypeRaw: invalid }),
    ).toBe(false);
  expect(layout.nativeDraft!.omittedButtonFields).toContain('m_actionType');
  expect(raw.equals(original)).toBe(true);
});

it('reconciles observations by identity on direct reopen, never by order or title', () => {
  const document = makeNativeDraft(raw, 'Original');
  const copy = structuredClone(document);
  const [first, second, third] = copy.layout.buttons;
  delete first.nativeOrigin!.actionTypeRaw;
  first.name = 'Edited';
  second.nativeOrigin!.actionTypeRaw = 0;
  third.nativeOrigin!.actionTypeRaw = 1;
  copy.layout.buttons.reverse();
  const opened = reconcileNativeDraft(document.layout, copy) as typeof document;
  expect(
    opened.layout.buttons.reverse().map((b) => b.nativeOrigin!.actionTypeRaw),
  ).toEqual([0, 1, undefined, 0, 'unreadable', 'unreadable', 42, undefined, 1, 0]);
  expect(opened.layout.buttons[0].name).toBe('Edited');
});
