import { it, expect } from 'vitest';
import { isTimelineFindMessage, isTimelineFindAction } from './timelineWindow';
import { MAX_FIND_TERMS } from './findDraft';

it('admits bounded Find drafts separately from clip actions', () => {
  const term = { group: '結果', name: '成功', exclude: false };
  const draft = { query: 'ノート', clauses: [[term]] };
  const message = {
    type: 'draft',
    documentId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee:1',
    draft,
  };
  expect(isTimelineFindMessage(message)).toBe(true);
  expect(isTimelineFindAction(message)).toBe(false);
  expect(isTimelineFindMessage({ ...message, documentId: 'stale' })).toBe(
    false,
  );
  for (const clauses of [
    [[]],
    [[{ ...term, exclude: 'true' }]],
    [[{ ...term, id: 'clip' }]],
    [Array(MAX_FIND_TERMS + 1).fill(term)],
  ]) {
    expect(
      isTimelineFindMessage({ ...message, draft: { ...draft, clauses } }),
    ).toBe(false);
  }
});
