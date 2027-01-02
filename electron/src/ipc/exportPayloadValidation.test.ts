import { expect, it } from 'vitest';
import { isExportClipsPayload } from './exportPayloadValidation';
const payload = {
  sourcePath: 'source.mp4',
  clips: [{ id: 'clip', actionName: 'Review', startTime: 0, endTime: 3 }],
  overlay: {
    enabled: false,
    showActionName: false,
    showActionIndex: false,
    showLabels: false,
    showMemo: false,
  },
};
it.each([undefined, 0, 2, 63])(
  'accepts a bounded source audio index %s',
  (audioTrackIndex) =>
    expect(
      isExportClipsPayload({
        ...payload,
        clips: [{ ...payload.clips[0], audioTrackIndex }],
      }),
    ).toBe(true),
);
it.each([-1, 64, 1.5, NaN, Infinity, '2', null])(
  'rejects an ambiguous audio index %s',
  (audioTrackIndex) =>
    expect(
      isExportClipsPayload({
        ...payload,
        clips: [{ ...payload.clips[0], audioTrackIndex }],
      }),
    ).toBe(false),
);

it('requires a source for media and bounded frames for source-free exports', () => {
  const sourceFree = { ...payload, sourcePath: '' };
  expect(isExportClipsPayload(sourceFree)).toBe(false);
  for (const frame of ['file:///slide.png', 'data:image/png;base64,AA==', 'https://example.invalid/a.png']) {
    expect(isExportClipsPayload({ ...sourceFree, clips: [{ ...payload.clips[0], slideFrame: frame }] })).toBe(false);
  }
  expect(isExportClipsPayload({ ...payload, exportMode: 'organizerRows' })).toBe(false);
  expect(isExportClipsPayload({ ...payload, exportMode: 'organizerRows', clips: [
    { ...payload.clips[0], organizerRow: { id: 'theme-a', name: 'Theme' } },
  ] })).toBe(true);
});

it('validates a distinct optional overlay title without changing the original action name', () => {
  const withTitle = (overlayActionName: unknown) => ({
    ...payload,
    clips: [{ ...payload.clips[0], overlayActionName }],
  });
  expect(isExportClipsPayload(withTitle('Organizer Review'))).toBe(true);
  expect(isExportClipsPayload(withTitle(undefined))).toBe(true);
  for (const invalid of ['', '   ', 10, null, { name: 'Review' }]) {
    expect(isExportClipsPayload(withTitle(invalid))).toBe(false);
  }
});

it('allows only a bounded sequence in one file, without secondary effects or arbitrary camera paths', () => {
  const sequenceViews = {count:3,fingerprint:'a'.repeat(64)};
  const scene = {...payload.clips[0], videoSource:'1.mp4', videoSource2:'2.mp4', sequenceViews};
  const request = {...payload, mode:'single', exportMode:'single', angleOption:'single', clips:[scene]};
  expect(isExportClipsPayload(request)).toBe(true);
  for (const change of [
    {sequenceViews:{...sequenceViews,sources:[]}}, {sequenceViews:null}, {sequenceViews:{...sequenceViews,count:9}},
    {sequenceViews:{...sequenceViews,fingerprint:'invalid'}},
    {videoSource2:undefined}, {freezeAt:1}, {audioTrackIndex:1},
  ]) expect(isExportClipsPayload({...request,clips:[{...scene,...change}]})).toBe(false);
  for (const change of [{mode:'dual'},{exportMode:'perRow'},{angleOption:'allAngles'}])
    expect(isExportClipsPayload({...request,...change})).toBe(false);
});

it('never extends a slide with a legacy freeze or accepts an audio track on a PNG', () => {
  const header = Buffer.alloc(33);
  header.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
  header.writeUInt32BE(1280, 16);
  header.writeUInt32BE(720, 20);
  const slide = {
    ...payload.clips[0], id: 'slide', endTime: 1,
    slideFrame: 'data:image/png;base64,' + header.toString('base64'),
  };
  for (const prefix of [[], payload.clips]) {
    const valid = (extra: object) => isExportClipsPayload({
      ...payload, clips: [...prefix, { ...slide, ...extra }],
    });
    expect(valid({})).toBe(true);
    expect(valid({ freezeAt: 0, freezeDuration: 180 })).toBe(false);
    expect(valid({ freezeDuration: 1 })).toBe(false);
    expect(valid({ audioTrackIndex: 0 })).toBe(false);
  }
});
