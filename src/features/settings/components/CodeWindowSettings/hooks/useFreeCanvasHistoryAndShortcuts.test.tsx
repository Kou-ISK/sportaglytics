/**
 * @vitest-environment jsdom
 */
import { act, cleanup, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { useFreeCanvasHistoryAndShortcuts } from './useFreeCanvasHistoryAndShortcuts';

afterEach(cleanup);

const initialLayout: CodeWindowLayout = {
  id: 'layout',
  name: 'Test',
  canvasWidth: 500,
  canvasHeight: 400,
  buttons: [
    {
      id: 'a',
      type: 'action',
      name: 'Attack',
      x: 20,
      y: 30,
      width: 100,
      height: 40,
    },
    {
      id: 'b',
      type: 'label',
      name: 'Result',
      labelValue: 'Good',
      x: 160,
      y: 90,
      width: 80,
      height: 40,
    },
  ],
  buttonLinks: [
    {
      id: 'ab',
      fromButtonId: 'a',
      toButtonId: 'b',
      type: 'activate',
    },
  ],
};

const dispatchShortcut = (
  key: string,
  options: KeyboardEventInit = {},
): void => {
  window.dispatchEvent(
    new KeyboardEvent('keydown', {
      key,
      metaKey: true,
      bubbles: true,
      ...options,
    }),
  );
};

const useHarness = () => {
  const [layout, setLayout] = useState(initialLayout);
  const [selectedButtonIds, setSelectedButtonIds] = useState(['a', 'b']);
  const shortcuts = useFreeCanvasHistoryAndShortcuts({
    layout,
    selectedButtonIds,
    onLayoutChange: setLayout,
    onSelectButtons: setSelectedButtonIds,
  });
  return { layout, selectedButtonIds, ...shortcuts };
};

describe('useFreeCanvasHistoryAndShortcuts', () => {
  it('copies and pastes the whole selected group as one history operation', () => {
    const { result } = renderHook(useHarness);

    act(() => dispatchShortcut('c'));
    act(() => dispatchShortcut('v'));

    expect(result.current.layout.buttons).toHaveLength(4);
    expect(result.current.layout.buttonLinks).toHaveLength(2);
    expect(result.current.selectedButtonIds).toHaveLength(2);
    expect(result.current.selectedButtonIds).not.toContain('a');
    expect(result.current.selectedButtonIds).not.toContain('b');

    act(() => dispatchShortcut('z'));
    expect(result.current.layout).toEqual(initialLayout);

    act(() => dispatchShortcut('z', { shiftKey: true }));
    expect(result.current.layout.buttons).toHaveLength(4);
    expect(result.current.layout.buttonLinks).toHaveLength(2);
  });

  it('deletes every selected button and attached link together', () => {
    const { result } = renderHook(useHarness);

    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }),
      );
    });

    expect(result.current.layout.buttons).toEqual([]);
    expect(result.current.layout.buttonLinks).toEqual([]);
    expect(result.current.selectedButtonIds).toEqual([]);
  });

  it('selects every button with Command+A', () => {
    const { result } = renderHook(() => {
      const [layout, setLayout] = useState(initialLayout);
      const [selectedButtonIds, setSelectedButtonIds] = useState<string[]>([]);
      useFreeCanvasHistoryAndShortcuts({
        layout,
        selectedButtonIds,
        onLayoutChange: setLayout,
        onSelectButtons: setSelectedButtonIds,
      });
      return selectedButtonIds;
    });

    act(() => dispatchShortcut('a'));
    expect(result.current).toEqual(['a', 'b']);
  });
});

it('does not delete selected buttons or links behind a properties dialog or context menu', () => {
  const { result, unmount } = renderHook(useHarness);
  for (const role of ['dialog', 'menu']) {
    const overlay = document.createElement('div');
    overlay.setAttribute('role', role);
    const control = document.createElement('button');
    overlay.append(control);
    document.body.append(overlay);
    control.focus();
    try {
      const event = new KeyboardEvent('keydown', {
        key: 'Backspace',
        bubbles: true,
        cancelable: true,
      });
      act(() => {
        control.dispatchEvent(event);
      });
      expect(result.current.layout.buttons).toHaveLength(2);
      expect(result.current.layout).toEqual(initialLayout);
      expect(event.defaultPrevented).toBe(false);
      expect(result.current.selectedButtonIds).toEqual(['a', 'b']);
    } finally {
      overlay.remove();
    }
  }
  unmount();
});

it('retains the verified source frame through Inspector move, style, undo twice and redo', async () => {
  const { recordingIdentity } =
    await import('../../../../../types/settings/workingShortcut');
  const original: CodeWindowLayout = {
    ...initialLayout,
    nativeDraft: { links: [] } as unknown as CodeWindowLayout['nativeDraft'],
    buttons: [
      {
        ...initialLayout.buttons[0],
        type: 'native',
        nativeOrigin: { kind: 0, role: 'code', ref: 1 },
      },
    ],
  };
  const { result } = renderHook(() => {
    const [layout, setLayout] = useState(original);
    const { updateLayoutWithHistory } = useFreeCanvasHistoryAndShortcuts({
      layout,
      selectedButtonIds: ['a'],
      onLayoutChange: setLayout,
      onSelectButtons: () => {},
    });
    return {
      layout,
      edit: (next: (typeof layout.buttons)[number]) =>
        updateLayoutWithHistory({ ...layout, buttons: [next] }, layout),
    };
  });
  const first = () => result.current.layout.buttons[0];
  act(() => result.current.edit({ ...first(), x: 70 }));
  act(() =>
    result.current.edit({
      ...first(),
      workingAppearance: { ...first().workingAppearance, stroke: '#445566' },
    }),
  );
  for (const [redo, x, stroke] of [
    [false, 70, undefined],
    [false, 20, undefined],
    [true, 70, undefined],
    [true, 70, '#445566'],
  ] as const) {
    act(() => dispatchShortcut('z', { shiftKey: redo }));
    expect(first().x).toBe(x);
    expect(first().workingAppearance?.stroke).toBe(stroke);
    expect(recordingIdentity(first(), original)).toEqual(
      recordingIdentity(original.buttons[0], original),
    );
  }
});
