import { describe, expect, it } from 'vitest';
import { buildCaptureCommand, parseCompletedSegments } from './captureCommand';

describe('live capture encoding', () => {
  it.each(['darwin', 'win32', 'linux'] as const)(
    'creates independently playable bounded segments on %s',
    (platform) => {
      const args = buildCaptureCommand(
        { id: 'one', name: 'Angle 1', kind: 'device' },
        '1080p',
        platform,
      );
      expect(args[args.indexOf('-protocol_whitelist') + 1]).toBe('pipe');
      expect(args).toContain('pipe:0');
      expect(args).toContain(
        'movflags=+frag_keyframe+empty_moov+default_base_moof',
      );
      if (platform === 'darwin') expect(args).not.toContain('-allow_sw');
      expect(args[args.indexOf('-bf') + 1]).toBe('0');
      expect(args[args.indexOf('-segment_time') + 1]).toBe('2');
      expect(args).toContain(
        platform === 'darwin'
          ? 'h264_videotoolbox'
          : platform === 'win32'
            ? 'h264_mf'
            : 'libx264',
      );
    },
  );
  it('bounds only Mac network decoder and simple filter workers', () => {
    const input = {
      id: 'one',
      name: 'Angle',
      kind: 'network',
      url: 'http://camera.example/live',
    } as const;
    const mac = buildCaptureCommand(input, '720p', 'darwin');
    const start = mac.indexOf('-threads:v');
    expect(start).toBeGreaterThan(0);
    expect(mac.slice(start, start + 4)).toEqual([
      '-threads:v',
      '2',
      '-filter_threads',
      '1',
    ]);
    expect(start + 3).toBeLessThan(mac.indexOf('-i'));
    const output = mac.slice(mac.indexOf('-i') + 2);
    expect(output).not.toContain('-threads:v');
    expect(output[output.indexOf('-c:v') + 1]).toBe('h264_videotoolbox');
    expect(output[output.indexOf('-b:v') + 1]).toBe('5M');
    expect(output[output.indexOf('-vf') + 1]).toContain('fps=30');
    for (const command of [
      buildCaptureCommand(input, '720p', 'win32'),
      buildCaptureCommand(input, '720p', 'linux'),
      ...(['h264', 'vp8'] as const).map((videoCodec) =>
        buildCaptureCommand(
          { id: 'one', name: 'Camera', kind: 'device', videoCodec },
          '720p',
          'darwin',
        ),
      ),
    ]) {
      expect(command).not.toContain('-threads:v');
      expect(command).not.toContain('-filter_threads');
    }
  });
  it('constrains nested playlists to network protocols and uses RTSP TCP', () => {
    const args = buildCaptureCommand(
      {
        id: 'one',
        name: 'Angle',
        kind: 'network',
        url: 'rtsp://camera.example/live',
      },
      '720p',
    );
    const protocols = args[args.indexOf('-protocol_whitelist') + 1].split(',');
    expect(protocols).not.toContain('file');
    expect(args).not.toContain('-bsf:v');
    expect(protocols).not.toContain('pipe');
    expect(args[args.indexOf('-rtsp_transport') + 1]).toBe('tcp');
    expect(args[args.indexOf('-timeout') + 1]).toBe('15000000');
    expect(args).not.toContain('-rw_timeout');
    expect(() =>
      buildCaptureCommand(
        { id: 'one', name: 'Angle', kind: 'network', url: 'file:///outside' },
        '720p',
      ),
    ).toThrow();
  });
  it.each(['rtmp', 'rtmps', 'http', 'https'])(
    'uses protocol I/O timeout for %s streams',
    (protocol) => {
      const args = buildCaptureCommand(
        {
          id: 'one',
          name: 'Angle',
          kind: 'network',
          url: `${protocol}://camera.example/live`,
        },
        '720p',
      );
      expect(args[args.indexOf('-rw_timeout') + 1]).toBe('15000000');
      expect(args).not.toContain('-rtsp_transport');
    },
  );
  it('publishes only complete CSV rows with safe paths and valid timestamps', () => {
    const csv =
      'segment-000000.mp4,0.000000,2.000000\n../outside.mp4,2,4\nsegment-000001.mp4,2,4\nsegment-000002.mp4,4,3\nsegment-000003.mp4,4,Infinity\nsegment-000004.mp4,4,90\nsegment-000005.mp4,4,6';
    expect(parseCompletedSegments(csv)).toEqual([
      { file: 'segment-000000.mp4', start: 0, end: 2 },
      { file: 'segment-000001.mp4', start: 2, end: 4 },
    ]);
  });
});

it('remuxes browser H.264 without a second video encode, retaining the VP8 compatibility path', () => {
  const copied = buildCaptureCommand(
    { id: 'one', name: 'Camera', kind: 'device', videoCodec: 'h264' },
    '1080p',
  );
  expect(copied[copied.indexOf('-c:v') + 1]).toBe('copy');
  expect(copied).not.toContain('-vf');
  const filter = copied[copied.indexOf('-bsf:v') + 1];
  expect(filter).toContain('setts=pts=PTS:dts=DTS:duration=');
  expect(filter).toContain('eq(DTS,PTS)*eq(NEXT_DTS,NEXT_PTS)');
  expect(filter).toContain('gt(DURATION,0)*gt(NEXT_DTS-DTS,DURATION)');
  expect(filter).toContain('lte((NEXT_DTS-DTS)*TB,0.25)');
  const fallback = buildCaptureCommand(
    { id: 'one', name: 'Camera', kind: 'device', videoCodec: 'vp8' },
    '1080p',
  );
  expect(fallback).toContain('-vf');
  expect(fallback).not.toContain('-bsf:v');
});
