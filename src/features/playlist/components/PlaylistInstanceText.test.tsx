// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles';
import { getAppTheme } from '../../../theme';
import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { buildPlaylistItemsFromTimeline } from '../../../shared/playlist/buildPlaylistItemsFromTimeline';
import { moveItemsToRow, renamePlaylistRow } from '../../../shared/playlist/playlistDocument';
import { isPlaylistItem } from '../../../types/ipc/playlistWindow';
import { buildLoadedPlaylistSnapshot, buildPlaylistPayload } from '../utils/playlistFileState';
import { playlistSourceTitle } from '../domain/playlistSourceTitle';
import { PlaylistInstanceText } from './PlaylistInstanceText';

it('keeps the original row and number after moving and renaming, but previews current titles and edits', () => {
  const sourceTimeline = [1, 2, 3].map((index) => ({
    id: String(index), actionName: 'Source', startTime: index, endTime: index + 1,
    labels: [{ group: 'Result', name: 'Win' }], memo: 'original',
  }));
  const items = buildPlaylistItemsFromTimeline([sourceTimeline[2], sourceTimeline[0]], {
    sourceTimeline, createId: (i) => String(i),
  });
  const doc = buildPlaylistPayload({
    items, name: 'Game', type: 'reference', itemAnnotations: {},
    videoSources: ['movie.mp4'], packagePath: null, rows: [
      { id: 'a', name: 'Default', enabled: true, order: 0 },
      { id: 'b', name: 'Next', enabled: true, order: 1 },
    ],
  });
  const moved = moveItemsToRow(doc, [items[0].id], 'b');
  const renamed = renamePlaylistRow(moved, 'b', 'Review');
  const snapshot = buildLoadedPlaylistSnapshot(JSON.parse(JSON.stringify(renamed)), 'game.stpl');
  const [first, second] = snapshot.items;
  const rows = snapshot.rows ?? [];
  expect(isPlaylistItem(first)).toBe(true);
  expect(isPlaylistItem({ ...first, sourceInstanceNumber: -1 })).toBe(false);
  expect(playlistSourceTitle(first)).toBe('元 #3 Source');
  expect(playlistSourceTitle({ ...first, sourceInstanceNumber: undefined })).toBe('Source');
  const { getByText, queryByText, rerender, container } = render(
    <PlaylistInstanceText item={first} items={snapshot.items} rows={rows} />,
    { wrapper: ({ children }) => <ThemeProvider theme={getAppTheme('dark')}>{children}</ThemeProvider> },
  );
  expect(getByText('#1 Review')).toBeTruthy();
  expect(getByText('Result: Win')).toBeTruthy();
  expect(getByText('original')).toBeTruthy();
  const edited = { ...second, note: 'changed' };
  rerender(<PlaylistInstanceText item={edited} items={[first, edited]} rows={rows} />);
  expect(getByText('#1 Default')).toBeTruthy();
  expect(getByText('changed')).toBeTruthy();
  expect(queryByText('original')).toBeNull();
  const slide = {
    id: 'title', timelineItemId: null, actionName: 'Intro',
    startTime: 0, endTime: 5, addedAt: 1, slide: { title: 'Intro', body: '' },
  };
  rerender(<PlaylistInstanceText item={slide} items={[slide, edited]} rows={rows} />);
  expect(container.textContent).toBe('');
  expect(sourceTimeline[0].memo).toBe('original');
});
