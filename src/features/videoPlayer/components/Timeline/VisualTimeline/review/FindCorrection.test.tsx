// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles';
import { getAppTheme } from '../../../../../../theme';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { FindDraft } from '../../../../../../types/ipc/findDraft';
import { useTimelineReview } from './useTimelineReview';
import { TimelineReviewView } from './TimelineReviewView';

const pass = { group: 'Play', name: 'Pass' };
const check = { group: 'Pending', name: 'Pass' };
const clips = [0, 1].map((i) => ({
  id: String(i),
  actionName: 'Carry',
  startTime: i,
  endTime: i + 1,
  memo: 'テスト',
  labels: [check],
}));
const activate = vi.fn();
const draft = vi.fn();
function Fixture({
  source = clips,
  initial,
}: {
  source?: typeof clips;
  initial?: FindDraft;
}) {
  const review = useTimelineReview(
    source,
    ['0'],
    initial?.query,
    true,
    initial?.clauses,
    draft,
  );
  return (
    <ThemeProvider theme={getAppTheme()}>
      <TimelineReviewView
        {...review}
        onActivate={activate}
        formatTime={String}
      />
    </ThemeProvider>
  );
}
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('only retains completed input and never jumps during composition', () => {
  const view = render(<Fixture />);
  const input = view.getByRole('textbox');
  fireEvent.compositionStart(input);
  fireEvent.change(input, { target: { value: 'てす' } });
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  fireEvent.keyDown(input, { key: 'Escape', keyCode: 229 });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(draft).not.toHaveBeenCalled();
  expect(activate).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: 'テスト' } });
  fireEvent.compositionEnd(input);
  expect(draft).toHaveBeenCalledWith({ query: 'テスト', clauses: [] });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(activate).toHaveBeenCalledOnce();
  expect(activate).toHaveBeenCalledWith('0');
});

it('refreshes a restored search on tag correction without selecting its next result', () => {
  const initial = {
    query: 'Pass',
    clauses: [
      [
        { ...check, exclude: false },
        { ...pass, exclude: true },
      ],
    ],
  };
  const view = render(<Fixture initial={initial} />);
  expect(view.getByRole('status').textContent).toContain('2 / 2');
  const source = [{ ...clips[0], labels: [check, pass] }, clips[1]];
  view.rerender(<Fixture initial={initial} source={source} />);
  expect(view.getByRole('status').textContent).toContain('1 / 2');
  expect(view.queryByRole('button', { pressed: true })).toBeNull();
  expect(draft).not.toHaveBeenCalled();
  expect(activate).not.toHaveBeenCalled();
  const input = view.getByRole('textbox');
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(activate).toHaveBeenCalledWith('1');
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(draft).toHaveBeenCalledWith({ query: '', clauses: [] });
  expect(source[0].labels).toEqual([check, pass]);
});
