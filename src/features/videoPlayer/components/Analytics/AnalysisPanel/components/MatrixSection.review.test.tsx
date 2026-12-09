/* @vitest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MatrixSection } from './MatrixSection';

it('selects first; double-click or keyboard plays cells and leaf headings without opening the drilldown', () => {
  const item = {
    id: 'a',
    actionName: 'Scrum',
    startTime: 2,
    endTime: 4,
    memo: '',
  };
  const onReviewInstances = vi.fn();
  const onSelectForReview = vi.fn();
  const onDrilldown = vi.fn();
  render(
    <MatrixSection
      rowHeaders={[{ parent: null, child: 'Scrum' }]}
      columnHeaders={[{ parent: null, child: 'Won' }]}
      rowParentSpans={new Map()}
      colParentSpans={new Map()}
      matrix={[[{ count: 1, entries: [item] }]]}
      onSelectForReview={onSelectForReview}
      onReviewInstances={onReviewInstances}
      onDrilldown={onDrilldown}
    />,
  );
  const count = screen.getByRole('button', { name: 'Scrum × Won、1件を再生' });
  fireEvent.click(count, { detail: 1 });
  expect(onSelectForReview).toHaveBeenCalledWith('Scrum × Won', [item]);
  expect(onReviewInstances).not.toHaveBeenCalled();
  expect(onDrilldown).not.toHaveBeenCalled();
  fireEvent.doubleClick(count);
  fireEvent.click(count, { detail: 0 });
  fireEvent.doubleClick(
    screen.getByRole('button', { name: 'Scrum、行の映像を再生' }),
  );
  fireEvent.doubleClick(
    screen.getByRole('button', { name: 'Won、列の映像を再生' }),
  );
  expect(onReviewInstances.mock.calls).toEqual(
    Array.from({ length: 4 }, () => [[item]]),
  );
  fireEvent.contextMenu(count);
  expect(onDrilldown).toHaveBeenCalledWith('Scrum × Won', [item]);
});

it('keeps the group and row text in accessible cell names and drilldowns', () => {
  const item = { id: 'a', actionName: 'Lineout', startTime: 1, endTime: 3, memo: '' };
  const onDrilldown = vi.fn();
  const onSelectForReview = vi.fn();
  render(
    <MatrixSection
      rowHeaders={[{ parent: 'Red', child: 'Lineout' }]}
      columnHeaders={[{ parent: 'Result', child: 'Won' }]}
      rowParentSpans={new Map([['Red', 1]])}
      colParentSpans={new Map([['Result', 1]])}
      matrix={[[{ count: 1, entries: [item] }]]}
      onSelectForReview={onSelectForReview}
      onReviewInstances={vi.fn()}
      onDrilldown={onDrilldown}
    />,
  );
  const cell = screen.getByRole('button', { name: 'Red Lineout × Result Won、1件を再生' });
  fireEvent.click(cell, { detail: 1 });
  expect(onSelectForReview).toHaveBeenCalledWith('Red Lineout × Result Won', [item]);
  fireEvent.contextMenu(cell);
  expect(onDrilldown).toHaveBeenCalledWith('Red Lineout × Result Won', [item]);
});
