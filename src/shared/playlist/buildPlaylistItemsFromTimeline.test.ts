import { describe, expect, it } from 'vitest';
import { buildPlaylistItemsFromTimeline } from './buildPlaylistItemsFromTimeline';

describe('buildPlaylistItemsFromTimeline', () => {
  it('maps timeline items with deterministic ids, timestamps, and video sources', () => {
    const playlistItems = buildPlaylistItemsFromTimeline(
      [
        {
          id: 'timeline-1',
          actionName: 'TeamA Pass',
          startTime: 12,
          endTime: 15,
          memo: 'switch play',
          labels: [{ name: 'success', group: 'result' }],
        },
      ],
      {
        now: () => 100,
        createId: () => 'playlist-1',
        videoSources: {
          primary: '/video/a.mp4',
          secondary: '/video/b.mp4',
        },
      },
    );

    expect(playlistItems).toEqual([
      {
        id: 'playlist-1',
        timelineItemId: 'timeline-1',
        actionName: 'TeamA Pass',
        startTime: 12,
        endTime: 15,
        note: 'switch play',
        labels: [{ name: 'success', group: 'result' }],
        addedAt: 100,
        videoSource: '/video/a.mp4',
        videoSource2: '/video/b.mp4',
      },
    ]);
  });
});

describe('source row snapshot', () => {
  const one = { id: '1', actionName: '__proto__', startTime: 1, endTime: 2, memo: 'keep' };
  const two = { ...one, id: '2', startTime: 4, endTime: 6 };
  const three = { ...two, id: '3' };
  const sourceTimeline = [two, { ...one, id: 'x', actionName: 'other' }, one, three];
  it('numbers the whole source row before filtering, retaining stable ties, repeats and requested order', () => {
    const items = buildPlaylistItemsFromTimeline([three, two, three], { sourceTimeline });
    expect(items.map((i) => i.sourceInstanceNumber)).toEqual([3, 2, 3]);
    expect(items.map((i) => i.note)).toEqual(['keep', 'keep', 'keep']);
    expect(sourceTimeline.map((i) => i.id)).toEqual(['2', 'x', '1', '3']);
  });

  it('never guesses the index of a foreign, ambiguous or stale selection', () => {
    const items = buildPlaylistItemsFromTimeline(
      [one, { ...two, startTime: 3 }, { ...two, actionName: 'other' }, { ...two, id: 'unknown' }],
      { sourceTimeline: [...sourceTimeline, { ...one }] },
    );
    expect(items.every((i) => i.sourceInstanceNumber === undefined)).toBe(true);
    expect(buildPlaylistItemsFromTimeline([two])[0].sourceInstanceNumber).toBeUndefined();
  });
});
