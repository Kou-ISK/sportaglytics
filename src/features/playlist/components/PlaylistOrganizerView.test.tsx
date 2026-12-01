// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PlaylistItem, PlaylistRow } from '../../../types/playlist/core';
import { PlaylistOrganizerView } from './PlaylistOrganizerView';

const makeItem = (id: string, rowId: string, rowOrder: number): PlaylistItem => ({
  id,
  timelineItemId: null,
  actionName: id,
  startTime: 1,
  endTime: 3,
  rowId,
  rowOrder,
  addedAt: 0,
});

describe('PlaylistOrganizerView', () => {
  it('renders row-owned clips and an empty row drop target', () => {
    const rows: PlaylistRow[] = [
      { id: 'attack', name: 'Attack', enabled: true, order: 0 },
      { id: 'defence', name: 'Defence', enabled: true, order: 1 },
    ];
    const onSelectItem = vi.fn();
    const onPlayItem = vi.fn();
    render(
      <PlaylistOrganizerView
        items={[makeItem('clip-1', 'attack', 0)]}
        rows={rows}
        currentIndex={0}
        selectedItemIds={new Set()}
        onSelectItem={onSelectItem}
        onPlayItem={onPlayItem}
      />,
    );

    // These are imported states, not checkboxes that pretend to be actionable.
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getAllByRole('img', { name: '行の状態: 有効' })).toHaveLength(2);
    expect(screen.getByTestId('organizer-row-attack').textContent).toContain('clip-1');
    expect(screen.getByTestId('organizer-empty-row-defence')).toBeTruthy();
    fireEvent.click(screen.getByTestId('organizer-clip-clip-1'));
    fireEvent.doubleClick(screen.getByTestId('organizer-clip-clip-1'));
    expect(onSelectItem).toHaveBeenCalledWith('clip-1', { additive: false, range: false });
    expect(onPlayItem).toHaveBeenCalledWith('clip-1');
  });
  it('distinguishes row-handle drops from selected clip drops even for duplicate row names', () => {
    const actions = { add: vi.fn(), rename: vi.fn(), remove: vi.fn(), reposition: vi.fn(), placeRow: vi.fn(),
      moveClips: vi.fn(), play: vi.fn(), export: vi.fn(), saveSlide: vi.fn() };
    const transfer = { setData: vi.fn(), effectAllowed: '' };
    const { getByTestId } = render(<PlaylistOrganizerView actions={actions}
      rows={['r1', 'r2'].map((id, order) => ({ id, name: 'Theme', enabled: !order, order }))}
      items={[makeItem('c1','r1',0), makeItem('c2','r1',1)]} currentIndex={0}
      selectedItemIds={new Set(['c1','c2'])} onSelectItem={vi.fn()} onPlayItem={vi.fn()} />);
    const target = getByTestId('organizer-row-r2');
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({ top: 10, height: 36 } as DOMRect);
    for (const [y, after] of [[12, false], [43, true]] as const) {
      fireEvent.dragStart(getByTestId('organizer-grip-r1'), { dataTransfer: transfer });
      fireEvent(target, new MouseEvent('drop', { bubbles: true, cancelable: true, clientY: y }));
      expect(actions.placeRow).toHaveBeenLastCalledWith('r1', 'r2', after);
    }
    expect(actions.moveClips).not.toHaveBeenCalled();
    fireEvent.dragStart(getByTestId('organizer-clip-c1'), { dataTransfer: transfer });
    fireEvent.drop(target);
    expect(actions.moveClips).toHaveBeenCalledWith(['c1', 'c2'], 'r2');
    fireEvent.drop(target);
    expect(actions.moveClips).toHaveBeenCalledTimes(1);
    expect(actions.placeRow).toHaveBeenCalledTimes(2);
  });
});
