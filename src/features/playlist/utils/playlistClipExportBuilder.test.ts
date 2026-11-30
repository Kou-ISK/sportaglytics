import { formatOverlayLines } from '../../../shared/clipExport/clipExportTextLayout';
import { DEFAULT_CLIP_EXPORT_OVERLAY_SETTINGS } from '../../../shared/clipExport/clipExportTypes';
import { describe, expect, it, vi } from 'vitest';
import type { PlaylistItem, PlaylistRow } from '../../../types/playlist/core';
import { buildPlaylistExportClips, buildPlaylistTextClips } from './playlistClipExportBuilder';

const sampleItems: PlaylistItem[] = [
  {
    id: 'item-1',
    timelineItemId: 'timeline-1',
    actionName: 'Try',
    startTime: 10,
    endTime: 14,
    labels: [{ group: 'Result', name: 'Positive' }],
    note: 'first note\nsecond line',
    addedAt: 1,
    annotation: {
      objects: [
        {
          id: 'draw-1',
          type: 'circle',
          color: '#fff',
          strokeWidth: 2,
          startX: 0,
          startY: 0,
          timestamp: 11,
        },
      ],
      freezeDuration: 3,
      freezeAt: 0,
    },
    videoSource: 'main.mp4',
    videoSource2: 'sub.mp4',
  },
  {
    id: 'item-2',
    timelineItemId: 'timeline-2',
    actionName: 'Try',
    startTime: 20,
    endTime: 24,
    addedAt: 2,
  },
];

describe('playlistClipExportBuilder', () => {
  it('builds playlist export clips with action indexes and annotation overlays', () => {
    const renderAnnotationPng = vi
      .fn()
      .mockReturnValueOnce('data:image/png;base64,primary')
      .mockReturnValueOnce('data:image/png;base64,secondary')
      .mockReturnValue(null);

    const clips = buildPlaylistExportClips({
      sourceItems: sampleItems,
      itemAnnotations: {},
      minFreezeDuration: 2,
      primaryContentRect: { width: 100, height: 50, offsetX: 0, offsetY: 0 },
      secondaryContentRect: { width: 100, height: 50, offsetX: 0, offsetY: 0 },
      primarySourceSize: { width: 1920, height: 1080 },
      secondarySourceSize: { width: 1280, height: 720 },
      renderAnnotationPng,
    });

    expect(clips).toHaveLength(2);
    expect(clips[0]).toMatchObject({
      id: 'item-1',
      actionIndex: 1,
      memo: 'first note\nsecond line',
      freezeAt: 1,
      freezeDuration: 3,
      annotationPngPrimary: 'data:image/png;base64,primary',
      annotationPngSecondary: 'data:image/png;base64,secondary',
      videoSource: 'main.mp4',
      videoSource2: 'sub.mp4',
    });
    expect(clips[1]).toMatchObject({
      id: 'item-2',
      actionIndex: 2,
      freezeAt: null,
      freezeDuration: 2,
    });
  });
});

it('exports distinct Studio frames in timestamp order and handles embedded offsets', () => {
  const first = sampleItems[0];
  const object = first.annotation!.objects[0];
  const render = vi.fn((objects) =>
    JSON.stringify(objects?.map((entry: { id: string }) => entry.id)),
  );
  const build = (videoSource: string, times: number[]) =>
    buildPlaylistExportClips({
      sourceItems: [
        {
          ...first,
          videoSource,
          annotation: {
            ...first.annotation!,
            objects: times.map((timestamp, index) => ({
              ...object,
              id: `frame-${index}`,
              timestamp,
            })),
          },
        },
      ],
      itemAnnotations: {},
      minFreezeDuration: 2,
      primaryContentRect: { width: 800, height: 450, offsetX: 0, offsetY: 0 },
      secondaryContentRect: { width: 800, height: 450, offsetX: 0, offsetY: 0 },
      primarySourceSize: { width: 1920, height: 1080 },
      secondarySourceSize: { width: 1920, height: 1080 },
      renderAnnotationPng: render,
    })[0];
  const reference = build('match.mp4', [13, 11, 11.05]);
  expect(reference.freezeFrames?.map((frame) => frame.time)).toEqual([1, 3]);
  expect(reference.freezeFrames?.[0].annotationPngPrimary).toBe(
    '["frame-1","frame-2"]',
  );
  expect(reference.freezeFrames?.[1].annotationPngPrimary).toBe('["frame-0"]');
  expect(build('./videos/clip.mp4', [3, 1, 1.05]).freezeFrames).toEqual(
    reference.freezeFrames,
  );
});

it('keeps moving/still layer order and keyframe offsets across embedded/reference exports', () => {
  const first = sampleItems[0];
  const base = first.annotation!.objects[0];
  const create = (embedded: boolean) =>
    buildPlaylistExportClips({
      sourceItems: [
        {
          ...first,
          videoSource: embedded ? './videos/clip.mp4' : 'match.mp4',
          annotation: {
            ...first.annotation!,
            objects: [
              { ...base, timestamp: embedded ? 1 : 11 },
              {
                ...base,
                id: 'moving',
                timestamp: embedded ? 0 : 10,
                baseWidth: 800,
                baseHeight: 450,
                motion: {
                  duration: 4,
                  keyframes: [
                    { time: 0, x: 0, y: 0 },
                    { time: 4, x: 80, y: 20 },
                  ],
                },
              },
            ],
          },
        },
      ],
      itemAnnotations: {},
      minFreezeDuration: 2,
      primaryContentRect: { width: 800, height: 450, offsetX: 0, offsetY: 0 },
      secondaryContentRect: { width: 800, height: 450, offsetX: 0, offsetY: 0 },
      primarySourceSize: { width: 1600, height: 900 },
      secondarySourceSize: { width: 1600, height: 900 },
      renderAnnotationPng: (objects) => objects?.[0].id ?? null,
    })[0];
  const reference = create(false);
  expect(reference.motionOverlays?.map((layer) => layer.png)).toEqual([
    'draw-1',
    'moving',
  ]);
  expect(reference.motionOverlays?.[1].keyframes[1]).toEqual({
    time: 4,
    x: 80,
    y: 20,
  });
  expect(reference.freezeFrames).toEqual([
    {
      time: 1,
      duration: 3,
      annotationPngPrimary: null,
      annotationPngSecondary: null,
    },
  ]);
  expect(create(true).motionOverlays).toEqual(reference.motionOverlays);
});

it('retains a moving object that starts before a trimmed clip, interpolating its initial position', () => {
  const first = sampleItems[0];
  const clip = buildPlaylistExportClips({
    sourceItems: [
      {
        ...first,
        startTime: 12,
        endTime: 14,
        annotation: {
          ...first.annotation!,
          objects: [
            {
              ...first.annotation!.objects[0],
              timestamp: 10,
              motion: {
                duration: 6,
                keyframes: [
                  { time: 0, x: 0, y: 0 },
                  { time: 3, x: 60, y: 30 },
                  { time: 6, x: 0, y: 0 },
                ],
              },
            },
          ],
        },
      },
    ],
    itemAnnotations: {},
    minFreezeDuration: 2,
    primaryContentRect: { width: 100, height: 50, offsetX: 0, offsetY: 0 },
    secondaryContentRect: { width: 100, height: 50, offsetX: 0, offsetY: 0 },
    primarySourceSize: { width: 100, height: 50 },
    secondarySourceSize: { width: 100, height: 50 },
    renderAnnotationPng: () => 'png',
  })[0];
  expect(clip.motionOverlays).toEqual([
    expect.objectContaining({
      start: 0,
      end: 2,
      keyframes: [
        { time: 0, x: 40, y: 20 },
        { time: 1, x: 60, y: 30 },
        { time: 2, x: 40, y: 20 },
      ],
    }),
  ]);
  expect(clip.freezeFrames).toEqual([]);
});

it.each([false, true])(
  'reports a Paint render failure instead of silently exporting without it (motion=%s)',
  (moving) => {
    const first = sampleItems[0];
    expect(() =>
      buildPlaylistExportClips({
        sourceItems: [
          {
            ...first,
            annotation: {
              ...first.annotation!,
              objects: [
                {
                  ...first.annotation!.objects[0],
                  motion: moving
                    ? { duration: 2, keyframes: [{ time: 0, x: 0, y: 0 }] }
                    : undefined,
                },
              ],
            },
          },
        ],
        itemAnnotations: {},
        minFreezeDuration: 2,
        primaryContentRect: { width: 100, height: 50, offsetX: 0, offsetY: 0 },
        secondaryContentRect: {
          width: 100,
          height: 50,
          offsetX: 0,
          offsetY: 0,
        },
        primarySourceSize: { width: 100, height: 50 },
        secondarySourceSize: { width: 100, height: 50 },
        renderAnnotationPng: () => null,
      }),
    ).toThrow('Paintの描画');
  },
);

it('omits Paint and freeze without changing source frames or instance text', () => {
  const item = sampleItems[0];
  const renderAnnotationPng = vi.fn(() => 'png');
  const sourceSize = { width: 100, height: 50 };
  const contentRect = { ...sourceSize, offsetX: 0, offsetY: 0 };
  const [clip] = buildPlaylistExportClips({
    sourceItems: [item],
    includeEffects: false,
    itemAnnotations: {},
    minFreezeDuration: 2,
    primaryContentRect: contentRect,
    secondaryContentRect: contentRect,
    primarySourceSize: sourceSize,
    secondarySourceSize: sourceSize,
    renderAnnotationPng,
  });
  expect(renderAnnotationPng).not.toHaveBeenCalled();
  expect(clip).toMatchObject({
    startTime: 10, endTime: 14, videoSource: 'main.mp4', videoSource2: 'sub.mp4',
    freezeFrames: [], freezeAt: null, chromaKey: undefined, motionOverlays: undefined,
    annotationPngPrimary: null, annotationPngSecondary: null,
    memo: item.note, labels: item.labels, actionIndex: 1,
  });
});

it('uses the current organizer row name in preview and export without rewriting clip metadata', () => {
  const items = [
    { ...sampleItems[0], rowId: 'review', actionName: 'SRC_ALPHA' },
    { ...sampleItems[1], rowId: 'review', actionName: 'SRC_BETA' },
    { ...sampleItems[0], id: 'same-name-row', rowId: 'other', actionName: 'SRC_GAMMA' },
    { ...sampleItems[1], id: 'third-row', rowId: 'play', actionName: 'SRC_DELTA' },
  ];
  const rows: PlaylistRow[] = [
    { id: 'review', name: 'ORG_REVIEW', order: 0, enabled: true },
    { id: 'other', name: 'ORG_REVIEW', order: 1, enabled: true },
    { id: 'play', name: 'Plays', order: 2, enabled: true },
  ];
  const selection = items.slice(1);
  const preview = buildPlaylistTextClips(selection, items, rows);
  const rect = { width: 100, height: 50, offsetX: 0, offsetY: 0 };
  const render = buildPlaylistExportClips({
    sourceItems: selection,
    playlistItems: items,
    rows,
    includeEffects: false,
    itemAnnotations: {},
    minFreezeDuration: 2,
    primaryContentRect: rect,
    secondaryContentRect: rect,
    primarySourceSize: rect,
    secondarySourceSize: rect,
    renderAnnotationPng: () => null,
  });
  const expected = ['#2 ORG_REVIEW', '#1 ORG_REVIEW', '#1 Plays'];
  const overlay = { ...DEFAULT_CLIP_EXPORT_OVERLAY_SETTINGS, enabled: true, showActionIndex: true };
  for (const clips of [preview, render]) {
    expect(clips.map((clip) => formatOverlayLines(clip, overlay)[0]?.text)).toEqual(expected);
    expect(clips.map(({ actionName }) => actionName)).toEqual(['SRC_BETA', 'SRC_GAMMA', 'SRC_DELTA']);
    expect(clips[1].labels).toEqual([{ group: 'Result', name: 'Positive' }]);
    expect(clips[1].memo).toEqual('first note\nsecond line');
  }
  const renamed = [{ ...rows[0], name: 'NEW_NAME' }, ...rows.slice(1)];
  expect(buildPlaylistTextClips(selection, items, renamed)[0].actionName).toBe('SRC_BETA');
  expect(buildPlaylistTextClips(selection, items, renamed)[0].overlayActionName).toBe('NEW_NAME');
  expect(buildPlaylistTextClips(sampleItems).map((clip) => formatOverlayLines(clip, overlay)[0]?.text)).toEqual(['#1 Try', '#2 Try']);
  expect(items.map(({ actionName }) => actionName)).toEqual(['SRC_ALPHA', 'SRC_BETA', 'SRC_GAMMA', 'SRC_DELTA']);
});
