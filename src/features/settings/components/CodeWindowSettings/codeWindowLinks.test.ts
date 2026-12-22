import { expect, it } from 'vitest';
import type { CodeWindowLayout } from '../../../../types/settings/coreTypes';
import { editCodePair } from './codeWindowLinks';

const layout: CodeWindowLayout = {
  id: 'source',
  name: 'Synthetic',
  canvasWidth: 500,
  canvasHeight: 160,
  buttons: ['a', 'b', 'c'].map((id) => ({
    id,
    type: 'action',
    name: id,
    x: 0,
    y: 0,
    width: 100,
    height: 30,
  })),
};
const [a, b, c] = layout.buttons;

it('keeps the direction, identity and order when changing an action, rejecting a chain or a reverse duplicate', () => {
  const one = editCodePair(layout, a, b, 'deactivate')!;
  const two = editCodePair(one, c, b, 'deactivate')!;
  const [first, second] = two.buttonLinks!;
  const next = editCodePair(two, a, b, 'start', first)!;
  expect(next.buttonLinks).toEqual([{ ...first, type: 'start' }, second]);
  expect(editCodePair(next, b, c, 'start')).toBeNull();
  expect(editCodePair(next, b, a, 'exclusive')).toBeNull();
  expect(editCodePair(next, c, b, 'exclusive', second)).toBeNull();
  expect(editCodePair(next, a, b, null, first)).toBeNull();
  expect(
    editCodePair(next, a, b, null, next.buttonLinks![0])?.buttonLinks,
  ).toEqual([second]);
  expect(layout.buttonLinks).toBeUndefined();
});

it('does not offer legacy conversion, ambiguous or detached endpoints, or native controls', () => {
  const doc = editCodePair(layout, a, b, 'exclusive')!;
  const legacy = { ...doc.buttonLinks![0], type: 'activate' as const };
  expect(
    editCodePair({ ...doc, buttonLinks: [legacy] }, a, b, 'start', legacy),
  ).toBeNull();
  expect(
    editCodePair({ ...layout, buttons: [a, b, { ...b }] }, a, b, 'start'),
  ).toBeNull();
  expect(editCodePair(layout, { ...a }, b, 'start')).toBeNull();
  const native = { ...a, type: 'native' as const };
  expect(
    editCodePair({ ...layout, buttons: [native, b] }, native, b, 'deactivate'),
  ).toBeNull();
});

it('blocks a repeated destination name on both creation and effect change, without rewriting the old edge', () => {
  const twin = { ...c, name: b.name };
  const doc = editCodePair(
    { ...layout, buttons: [a, b, twin] },
    a,
    b,
    'start',
  )!;
  expect(editCodePair(doc, a, twin, 'start')).toBeNull();
  const old = editCodePair(
    { ...layout, buttons: [b, twin] },
    b,
    twin,
    'deactivate',
  )!;
  const [stop] = old.buttonLinks!;
  expect(editCodePair(old, b, twin, 'start', stop)).toBeNull();
  expect(stop.type).toBe('deactivate');
});
