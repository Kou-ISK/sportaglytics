import { describe, expect, it } from 'vitest';
import { resolveButtonDragSelection } from './useFreeCanvasDragState';

describe('resolveButtonDragSelection', () => {
  it('keeps the full selection when dragging an already selected button', () => {
    expect(
      resolveButtonDragSelection({
        id: 'button-b',
        additive: false,
        selectedButtonIds: ['button-a', 'button-b', 'button-c'],
      }),
    ).toEqual(['button-a', 'button-b', 'button-c']);
  });

  it('selects only the dragged button when it is outside the current selection', () => {
    expect(
      resolveButtonDragSelection({
        id: 'button-d',
        additive: false,
        selectedButtonIds: ['button-a', 'button-b'],
      }),
    ).toEqual(['button-d']);
  });

  it('toggles a button when additive selection is requested', () => {
    expect(
      resolveButtonDragSelection({
        id: 'button-a',
        additive: true,
        selectedButtonIds: ['button-a', 'button-b'],
      }),
    ).toEqual(['button-b']);
  });
});

it('allows position unlock only for readable flags and never moves a group from a fixed anchor', async () => {
  const { moveSelectedButtons } = await import('./freeCanvasDragOperations');
  const { positionLocked } =
    await import('../../../../../types/settings/workingAppearance');
  const fixed = {
    type: 'native' as const,
    id: 'a',
    name: 'A',
    x: 0,
    y: 0,
    width: 20,
    height: 20,
    nativeOrigin: {
      role: 'code' as const,
      ref: 1,
      kind: 0,
      frameIsLocked: true,
    },
  };
  const free = {
    ...fixed,
    id: 'b',
    x: 50,
    workingAppearance: { locked: false },
  };
  const args = {
    layout: {
      id: 'l',
      name: 'Canvas',
      canvasWidth: 200,
      canvasHeight: 100,
      buttons: [fixed, free],
    },
    snapshot: { a: { x: 0, y: 0 }, b: { x: 50, y: 0 } },
    gridSize: 10,
    pointer: { x: 90, y: 20 },
    dragOffset: { x: 0, y: 0 },
  };
  expect(moveSelectedButtons({ ...args, draggedButton: fixed })).toBe(
    args.layout,
  );
  const moved = moveSelectedButtons({ ...args, draggedButton: free });
  expect(moved.buttons[0]).toBe(fixed);
  expect(moved.buttons[1]).toMatchObject({ x: 90, y: 20 });
  expect(
    positionLocked({
      ...free,
      nativeOrigin: { ...free.nativeOrigin, frameIsLocked: 'unreadable' },
    }),
  ).toBe(true);
});
