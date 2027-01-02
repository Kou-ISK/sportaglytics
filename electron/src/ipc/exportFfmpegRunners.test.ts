vi.mock('./exportTextMeasurement', () => ({
  createClipTextMeasurer:
    () => async (text: string, _bold: boolean, size: number) =>
      [...text].length * size,
}));
vi.mock('./packageMediaCompositionService', () => ({
  probeMedia: vi.fn(async () => ({ width: 1920, height: 1080 })),
}));
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hasExportAudio } from './exportAudioProbe';
vi.mock('./exportAudioProbe', () => ({ hasExportAudio: vi.fn(async () => true) }));
import { runFfmpegSingle } from './exportFfmpegRunners';
import { runFfmpegProcess } from './exportFfmpegProcess';
import { H264_ENCODER_ARGS } from '../mediaTools';
import { resolveMediaCopyMode } from './exportStreamCopy';
vi.mock('./exportStreamCopy', () => ({
  resolveMediaCopyMode: vi.fn(async () => 'keyframe-range'),
}));

vi.mock('./exportFfmpegProcess', () => ({
  concatFfmpegFiles: vi.fn(),
  runFfmpegProcess: vi.fn(() => Promise.resolve()),
}));

const mockedRunFfmpegProcess = vi.mocked(runFfmpegProcess);

const getFfmpegPath = (): string => '/ffmpeg';
const getJapaneseFontPath = (): string => '/font.ttf';
const escapeDrawtext = (text: string): string => text;

describe('runFfmpegSingle', () => {
  beforeEach(() => {
    mockedRunFfmpegProcess.mockClear();
    vi.mocked(resolveMediaCopyMode).mockResolvedValue('keyframe-range');
  });

  it('saves a complete source without changing compressed data or timestamps', async () => {
    vi.mocked(resolveMediaCopyMode).mockResolvedValue('whole-file');
    await runFfmpegSingle({
      getFfmpegPath,
      sourcePath: '/source.mp4',
      clip: { startTime: 0, endTime: 16 },
      outputPath: '/out.mp4',
      overlayEnabled: false,
      overlayLines: [],
      getJapaneseFontPath,
      escapeDrawtext,
    });
    const args = mockedRunFfmpegProcess.mock.calls[0][1];
    expect(args).toEqual(expect.arrayContaining(['-copyts', '-c', 'copy']));
    expect(args).not.toContain('-ss');
    expect(args).not.toContain('-t');
  });

  it('accurately seeks and encodes when a copy would change the requested boundaries', async () => {
    vi.mocked(resolveMediaCopyMode).mockResolvedValue(null);
    await runFfmpegSingle({
      getFfmpegPath,
      sourcePath: '/source.mp4',
      clip: { startTime: 3600.25, endTime: 3602.25 },
      outputPath: '/out.mp4',
      overlayEnabled: false,
      overlayLines: [],
      getJapaneseFontPath,
      escapeDrawtext,
    });
    const args = mockedRunFfmpegProcess.mock.calls[0][1];
    expect(args.indexOf('-ss')).toBeLessThan(args.indexOf('-i'));
    expect(args).toContain('3600.25');
    expect(args).not.toContain('copy');
    expect(args[args.indexOf('-filter_complex') + 1]).toContain(
      'trim=duration=2',
    );
  });

  it('uses stream copy when exporting a plain single-angle clip', async () => {
    await runFfmpegSingle({
      getFfmpegPath,
      sourcePath: '/source.mp4',
      clip: { startTime: 10, endTime: 14 },
      outputPath: '/out.mp4',
      overlayEnabled: false,
      overlayLines: [],
      annotationPath: null,
      getJapaneseFontPath,
      escapeDrawtext,
    });

    expect(mockedRunFfmpegProcess).toHaveBeenCalledWith(getFfmpegPath, [
      '-n',
      '-ss',
      '10',
      '-i',
      '/source.mp4',
      '-t',
      '4',
      '-map',
      '0:v',
      '-map',
      '0:a?',
      '-c',
      'copy',
      '-avoid_negative_ts',
      'make_zero',
      '/out.mp4',
    ]);
  });

  it('keeps re-encoding when an overlay is enabled', async () => {
    await runFfmpegSingle({
      getFfmpegPath,
      sourcePath: '/source.mp4',
      clip: { startTime: 10, endTime: 14 },
      outputPath: '/out.mp4',
      overlayEnabled: true,
      overlayLines: [{ text: '#1 Scrum', isBold: true }],
      annotationPath: null,
      getJapaneseFontPath,
      escapeDrawtext,
    });

    const args = mockedRunFfmpegProcess.mock.calls[0]?.[1] ?? [];
    expect(args).toContain('-filter_complex');
    expect(args).toEqual(expect.arrayContaining(H264_ENCODER_ARGS));
    expect(args).not.toContain('copy');
  });

  it('keeps re-encoding when a freeze frame is present', async () => {
    await runFfmpegSingle({
      getFfmpegPath,
      sourcePath: '/source.mp4',
      clip: { startTime: 10, endTime: 14, freezeAt: 2, freezeDuration: 1 },
      outputPath: '/out.mp4',
      overlayEnabled: false,
      overlayLines: [],
      annotationPath: null,
      getJapaneseFontPath,
      escapeDrawtext,
    });

    const args = mockedRunFfmpegProcess.mock.calls[0]?.[1] ?? [];
    expect(args).toContain('-filter_complex');
    expect(args).toEqual(expect.arrayContaining(H264_ENCODER_ARGS));
    expect(args).not.toContain('copy');
  });
});

it('keeps Studio overlays on their own frames after inserted pauses', async () => {
  mockedRunFfmpegProcess.mockClear();
  const progress = vi.fn();
  await runFfmpegSingle({
    getFfmpegPath,
    sourcePath: '/source.mp4',
    clip: {
      startTime: 0,
      endTime: 10,
      freezeFrames: [
        { time: 0, duration: 2, primary: '/first.png' },
        { time: 5, duration: 3, primary: '/second.png' },
      ],
    },
    outputPath: '/out.mp4',
    overlayEnabled: false,
    overlayLines: [],
    getJapaneseFontPath,
    escapeDrawtext,
    onProgress: progress,
  });
  const args = mockedRunFfmpegProcess.mock.calls[0][1];
  const filters = args[args.indexOf('-filter_complex') + 1];
  expect(filters).toContain('tpad=start_mode=clone:start_duration=2');
  expect(filters).toContain('trim=end=7');
  expect(filters).toContain('atrim=start=0:end=5,asetpts=PTS-STARTPTS');
  expect(filters).toContain('atrim=start=5:end=10,asetpts=PTS-STARTPTS');
  expect(filters).not.toContain('adelay=');
  expect(filters).toContain('concat=n=4:v=0:a=1');
  expect(filters).toContain('between(t,0,2)');
  expect(filters).toContain('between(t,7,10)');
  expect(args).toContain('/first.png');
  expect(args).toContain('/second.png');
  expect(mockedRunFfmpegProcess.mock.calls[0][2]).toMatchObject({
    durationSeconds: 15,
  });
});

it('carries an explicit audio index through the accurate encoder fallback', async () => {
  mockedRunFfmpegProcess.mockClear();
  await runFfmpegSingle({
    getFfmpegPath,
    sourcePath: '/source.mp4',
    clip: { startTime: 1, endTime: 4, audioTrackIndex: 2 },
    outputPath: '/out.mp4',
    overlayEnabled: false,
    overlayLines: [],
    getJapaneseFontPath,
    escapeDrawtext,
  });
  const args = mockedRunFfmpegProcess.mock.calls[0][1];
  expect(args[args.indexOf('-filter_complex') + 1]).toContain(
    '[0:a:2]atrim=duration=3',
  );
  expect(args).not.toContain('copy');
});

it('maps an explicit sole audio track during an already-qualified whole-file copy', async () => {
  mockedRunFfmpegProcess.mockClear();
  vi.mocked(resolveMediaCopyMode).mockResolvedValue('whole-file');
  await runFfmpegSingle({
    getFfmpegPath,
    sourcePath: '/source.mp4',
    clip: { startTime: 0, endTime: 16, audioTrackIndex: 0 },
    outputPath: '/out.mp4',
    overlayEnabled: false,
    overlayLines: [],
    getJapaneseFontPath,
    escapeDrawtext,
  });
  expect(resolveMediaCopyMode).toHaveBeenLastCalledWith(
    '/source.mp4',
    0,
    16,
    0,
    expect.any(Function),
  );
  const args = mockedRunFfmpegProcess.mock.calls[0][1];
  expect(args).toContain('0:a:0');
  expect(args).toContain('copy');
  expect(args).not.toContain('0:a?');
});

it('preserves a requested short interval in copy and encode arguments', async () => {
  for (const mode of ['keyframe-range', null] as const) {
    mockedRunFfmpegProcess.mockClear();
    vi.mocked(resolveMediaCopyMode).mockResolvedValue(mode);
    await runFfmpegSingle({
      getFfmpegPath,
      sourcePath: '/source.mp4',
      clip: { startTime: 0, endTime: 0.2 },
      outputPath: '/out.mp4',
      overlayEnabled: false,
      overlayLines: [],
      getJapaneseFontPath,
      escapeDrawtext,
    });
    const args = mockedRunFfmpegProcess.mock.calls[0][1];
    if (mode) expect(args[args.indexOf('-t') + 1]).toBe('0.2');
    else
      expect(args[args.indexOf('-filter_complex') + 1]).toContain(
        'trim=duration=0.2',
      );
  }
});

it('reuses a conclusive audio inspection and rejects an absent explicit track', async () => {
  const params = {
    getFfmpegPath,
    sourcePath: '/source.mp4',
    clip: { startTime: 1, endTime: 2 },
    outputPath: '/out.mp4',
    overlayEnabled: false,
    overlayLines: [],
    getJapaneseFontPath,
    escapeDrawtext,
  };
  vi.mocked(hasExportAudio).mockClear();
  vi.mocked(resolveMediaCopyMode).mockImplementationOnce(async (_, __, ___, ____, audio) => {
    audio?.(false);
    return null;
  });
  await runFfmpegSingle(params);
  expect(hasExportAudio).not.toHaveBeenCalled();
  expect(mockedRunFfmpegProcess.mock.calls.at(-1)?.[1].join(' ')).toContain('anullsrc');
  vi.mocked(resolveMediaCopyMode).mockResolvedValueOnce(null);
  vi.mocked(hasExportAudio).mockResolvedValueOnce(false);
  await expect(runFfmpegSingle({ ...params, clip: { ...params.clip, audioTrackIndex: 0 } }))
    .rejects.toThrow('選択した音声トラックがありません');
  expect(hasExportAudio).toHaveBeenCalledWith('/source.mp4');
});
