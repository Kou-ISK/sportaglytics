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

it('edits ordered labels without changing old endpoint semantics or guessing unsupported references', () => {
  const label: typeof b = {
    ...b,
    type: 'label',
    name: 'To',
    labelValue: 'Visitor',
  };
  const source = { ...layout, buttons: [a, label, c] };
  const first = editCodePair(source, a, label, 'label-before')!;
  expect(first.buttonLinks?.[0].type).toBe('label-before');
  const changed = editCodePair(
    first,
    a,
    label,
    'label-after',
    first.buttonLinks![0],
  )!;
  expect(changed.buttonLinks?.[0]).toEqual({
    ...first.buttonLinks![0],
    type: 'label-after',
  });
  expect(
    editCodePair(changed, a, label, null, changed.buttonLinks![0])?.buttonLinks,
  ).toEqual([]);
  expect(editCodePair(changed, a, c, 'start')).toBeNull();
  expect(editCodePair(changed, a, c, 'exclusive')).toBeTruthy();
  expect(editCodePair(source, a, label, 'exclusive')).toBeNull();
  expect(editCodePair(source, a, c, 'label-before')).toBeNull();
  for (const patch of [
    { scriptSource: 'IF (unknown)' },
    { nativeOrigin: { ref: 2, kind: 1, role: 'label' as const } },
    { labelTargetMode: 'linked' as const },
    { labelValue: '' },
  ]) {
    const invalid = { ...label, ...patch };
    expect(
      editCodePair(
        { ...layout, buttons: [a, invalid] },
        a,
        invalid,
        'label-before',
      ),
    ).toBeNull();
  }
});

it('edits the destinations of a scoped label and never widens it when the last target is removed', async () => {
  const { removeCanvasButtons } =
    await import('../../../../types/settings/workingCanvas');
  const label = {
    ...c,
    type: 'label' as const,
    labelTargetMode: 'linked' as const,
    labelValue: 'Example',
  };
  const initial = { ...layout, buttons: [a, b, label] };
  const scoped = editCodePair(initial, label, a, 'exclusive')!;
  const edge = scoped.buttonLinks![0];
  const bound = scoped.buttons[2];
  const updated = editCodePair(scoped, bound, a, 'deactivate', edge)!;
  expect(updated.buttonLinks).toEqual([{ ...edge, type: 'deactivate' }]);
  expect(
    editCodePair(updated, bound, a, 'start', updated.buttonLinks![0]),
  ).toBeNull();
  expect(
    editCodePair(updated, bound, a, null, updated.buttonLinks![0])?.buttons[2],
  ).toEqual(label);
  const removed = removeCanvasButtons(updated, [a.id]);
  expect(removed.buttonLinks).toEqual([]);
  expect(removed.buttons).toEqual([b, label]);
  expect(
    editCodePair(removed, bound, b, 'exclusive')?.buttonLinks,
  ).toHaveLength(1);
});

it('keeps a receiver label and a separate scoped finish editable in either order', () => {
  const marker = {
    ...a,
    id: 'marker',
    type: 'label' as const,
    name: 'Phase',
    labelValue: 'Started',
  };
  const finish = {
    ...marker,
    id: 'finish',
    name: 'Outcome',
    labelValue: 'Won',
    labelTargetMode: 'linked' as const,
  };
  const doc = { ...layout, buttons: [a, b, c, marker, finish] };
  const initial = editCodePair(doc, a, b, 'start')!;
  const switcher = editCodePair(initial, c, a, 'exclusive')!;
  for (const first of [true, false]) {
    const restricted = editCodePair(
      first ? editCodePair(switcher, b, marker, 'label-after')! : switcher,
      finish,
      b,
      'exclusive',
    )!;
    const combined = first
      ? restricted
      : editCodePair(restricted, b, marker, 'label-after')!;
    const edge = combined.buttonLinks!.find(
      (l) => l.fromButtonId === finish.id,
    )!;
    const stop = editCodePair(
      combined,
      combined.buttons.find((x) => x.id === finish.id)!,
      b,
      'deactivate',
      edge,
    )!;
    expect(stop.buttonLinks).toContainEqual({ ...edge, type: 'deactivate' });
    expect(editCodePair(stop, b, c, 'start')).toBeNull();
    expect(editCodePair(stop, b, c, 'exclusive')).toBeNull();
    expect(
      editCodePair(
        stop,
        b,
        marker,
        'label-before',
        stop.buttonLinks!.find((l) => l.toButtonId === marker.id),
      ),
    ).toBeNull();
  }
});

it('requires a separate scoped recipient and refuses chains, imported endpoints and competing starts', () => {
  const label = {
    ...a,
    id: 'tag',
    type: 'label' as const,
    name: 'Outcome',
    labelValue: 'Won',
    labelTargetMode: 'linked' as const,
  };
  const initial = { ...layout, buttons: [a, b, c, label] };
  expect(editCodePair(initial, label, b, 'start')).toBeNull();
  const bound = editCodePair(initial, label, a, 'deactivate')!;
  const handoff = editCodePair(bound, label, b, 'start')!;
  expect(handoff.buttonLinks?.map((l) => l.type)).toEqual([
    'deactivate',
    'start',
  ]);
  expect(editCodePair(handoff, label, c, 'start')).toBeNull();
  expect(editCodePair(handoff, b, c, 'deactivate')).toBeNull();
  expect(editCodePair(handoff, c, b, 'start')).toBeNull();
  for (const target of [
    { ...b, type: 'native' as const },
    { ...b, scriptSource: 'SHOW "Other"' },
    { ...b, name: a.name },
  ]) {
    expect(
      editCodePair(
        { ...bound, buttons: [a, target, c, label] },
        label,
        target,
        'start',
      ),
    ).toBeNull();
  }
  const detached = editCodePair(
    handoff,
    label,
    a,
    null,
    handoff.buttonLinks![0],
  )!;
  expect(detached.buttons[3].labelTargetMode).toBe('linked');
  expect(
    editCodePair(detached, label, c, 'deactivate')?.buttonLinks,
  ).toHaveLength(2);
});
