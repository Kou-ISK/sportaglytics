import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SportscodeImportRequest } from '../../../src/shared/timeline/sportscodeImport';
import { createPackage } from './packageCreationService';
import {
  importNativeSportscodePackage,
  importSportscodePackage,
  isSportscodeImportRequest,
  previewNativeSportscodePackage,
  readSportscodeXmlSource,
} from './sportscodeImportService';

vi.mock('./packageCreationService', () => ({ createPackage: vi.fn() }));
const roots: string[] = [];
beforeEach(() => {
  vi.mocked(createPackage).mockImplementation(
    async (directory, name, sources) => {
      const folder = path.join(directory, name);
      await fs.mkdir(path.join(folder, '.metadata'), { recursive: true });
      await fs.mkdir(path.join(folder, 'videos'));
      const angles = await Promise.all(
        (
          sources as Array<{
            id: string;
            name: string;
            role?: 'primary' | 'secondary';
            clips: Array<{ id: string; source: string }>;
          }>
        ).map(async (source, index) => {
          const relativePath =
            index === 0 ? 'videos/source.mp4' : `videos/source-${index}.mp4`;
          const absolutePath = path.join(folder, relativePath);
          await fs.copyFile(source.clips[0].source, absolutePath);
          return {
            id: source.id,
            name: source.name,
            role: source.role,
            sourceKind: 'local' as const,
            relativePath,
            absolutePath,
            clips: [
              {
                id: source.clips[0].id,
                sourceKind: 'local' as const,
                relativePath,
                absolutePath,
                gapBeforeSeconds: 0,
                timelineStartSeconds: 0,
                durationSeconds: 60,
              },
            ],
          };
        }),
      );
      await fs.writeFile(
        path.join(folder, '.metadata/config.json'),
        JSON.stringify({ packageFormatVersion: 1, angles }),
      );
      await fs.writeFile(
        path.join(folder, 'timeline.json'),
        '{"version":2,"rows":[],"instances":[]}',
      );
      return {
        timelinePath: path.join(folder, 'timeline.json'),
        tightViewPath: angles[0].absolutePath,
        wideViewPath: angles[1]?.absolutePath ?? null,
        angles,
        metaDataConfigFilePath: path.join(folder, '.metadata/config.json'),
      };
    },
  );
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  await Promise.all(
    roots
      .splice(0)
      .map((root) => fs.rm(root, { recursive: true, force: true })),
  );
});
const fixture = async (): Promise<SportscodeImportRequest> => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sportscode-safe-'));
  roots.push(root);
  const xmlPath = path.join(root, '架空 #%.xml');
  await fs.writeFile(
    xmlPath,
    '<file><ALL_INSTANCES><instance><ID>1</ID><start>1.25</start><end>2.5</end><code>攻撃</code></instance></ALL_INSTANCES></file>',
  );
  const videoPath = path.join(root, '映像 #%.mp4');
  await fs.writeFile(videoPath, 'original-video');
  return {
    xmlPath,
    xmlSha256: (await readSportscodeXmlSource(xmlPath)).sha256,
    videoPath,
    directory: root,
    packageName: '日本語 🙂 #%',
    offsetSeconds: 0,
    sessionStart: null,
    warnings: [],
    document: {
      version: 2,
      rows: [{ id: 'r', name: '攻撃', color: '#123456' }],
      instances: [
        {
          id: 'sportscode-1',
          actionName: '攻撃',
          startTime: 1.25,
          endTime: 2.5,
          memo: '長いノート',
          labels: [
            { group: '位置', name: '中央' },
            { group: '方向', name: '中央' },
          ],
        },
      ],
    },
  };
};
it('publishes only the complete validated copy and leaves readonly originals unchanged', async () => {
  const request = await fixture();
  const xml = await fs.readFile(request.xmlPath);
  const video = await fs.readFile(request.videoPath);
  await fs.chmod(request.xmlPath, 0o444);
  await fs.chmod(request.videoPath, 0o444);
  const result = await importSportscodePackage(request);
  const destination = path.join(
    await fs.realpath(request.directory),
    `${request.packageName}.stpkg`,
  );
  expect(result.timelinePath).toBe(path.join(destination, 'timeline.json'));
  expect(result.angles[0].clips[0].absolutePath).toBe(
    path.join(destination, 'videos/source.mp4'),
  );
  expect(JSON.parse(await fs.readFile(result.timelinePath, 'utf8'))).toEqual(
    request.document,
  );
  expect(await fs.readFile(request.xmlPath)).toEqual(xml);
  expect(await fs.readFile(request.videoPath)).toEqual(video);
  expect((await fs.stat(request.xmlPath)).mode & 0o777).toBe(0o444);
  expect(
    (await fs.readdir(request.directory)).some((name) =>
      name.startsWith('.sportaglytics-import-'),
    ),
  ).toBe(false);
});
it.each(['EACCES', 'ENOSPC', 'EIO'])(
  'cleans a failed stage without touching originals: %s',
  async (code) => {
    const request = await fixture();
    const original = await fs.readFile(request.videoPath);
    // This failure is persistent; a single Windows denial may recover.
    vi.spyOn(fs, 'rename').mockRejectedValue(
      Object.assign(new Error(code), { code }),
    );
    await expect(importSportscodePackage(request)).rejects.toThrow(code);
    expect(await fs.readFile(request.videoPath)).toEqual(original);
    expect((await fs.readdir(request.directory)).sort()).toEqual(
      ['架空 #%.xml', '映像 #%.mp4'].sort(),
    );
  },
);
it('rejects a duplicate destination without overwriting its data', async () => {
  const request = await fixture();
  const target = path.join(request.directory, `${request.packageName}.stpkg`);
  await fs.mkdir(target);
  await fs.writeFile(path.join(target, 'sentinel'), 'keep');
  await expect(importSportscodePackage(request)).rejects.toThrow('同名');
  expect(await fs.readFile(path.join(target, 'sentinel'), 'utf8')).toBe('keep');
  expect(createPackage).not.toHaveBeenCalled();
});
it('rejects times beyond the chosen video rather than clamping or completing a partial project', async () => {
  const request = await fixture();
  request.document.instances[0].endTime = 61;
  await expect(importSportscodePackage(request)).rejects.toThrow('映像の長さ');
  expect((await fs.readdir(request.directory)).sort()).toEqual(
    ['架空 #%.xml', '映像 #%.mp4'].sort(),
  );
});
it('detects a changed source before copying', async () => {
  const request = await fixture();
  await fs.appendFile(request.xmlPath, '\n<!-- change -->');
  await expect(importSportscodePackage(request)).rejects.toThrow('選択後');
  expect(createPackage).not.toHaveBeenCalled();
});
it('rejects missing media and unsafe payloads before creating output', async () => {
  const request = await fixture();
  await fs.unlink(request.videoPath);
  await expect(importSportscodePackage(request)).rejects.toThrow();
  expect(createPackage).not.toHaveBeenCalled();
  expect(
    isSportscodeImportRequest({ ...request, offsetSeconds: Number.NaN }),
  ).toBe(false);
  expect(
    isSportscodeImportRequest({
      ...request,
      document: { version: 99, rows: [], instances: [] },
    }),
  ).toBe(false);
  expect(
    isSportscodeImportRequest({
      ...request,
      document: { ...request.document, rows: [] },
    }),
  ).toBe(false);
});
it('rejects native packages and external entities as XML sources', async () => {
  const request = await fixture();
  await expect(
    readSportscodeXmlSource(request.xmlPath.replace(/\.xml$/, '.scpkg')),
  ).rejects.toThrow('.xml');
  await fs.writeFile(
    request.xmlPath,
    '<!DOCTYPE file SYSTEM "https://example.invalid/external"><file/>',
  );
  await expect(readSportscodeXmlSource(request.xmlPath)).rejects.toThrow(
    '外部参照',
  );
});

it('rejects a destination anywhere in a Sportscode original even when both selected files are external', async () => {
  const request = await fixture();
  const destination = path.join(
    request.directory,
    'Another.scpkg',
    '..archive',
  );
  await fs.mkdir(destination, { recursive: true });
  await expect(
    importSportscodePackage({ ...request, directory: destination }),
  ).rejects.toThrow('パッケージの外');
  expect(await fs.readdir(destination)).toEqual([]);
});

const nativeFixture = async () => {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'sportscode-native-'),
  );
  roots.push(directory);
  const source = path.join(directory, 'Original.SCVideo');
  const video = path.join(source, 'Video');
  const stream = path.join(video, 'Stream0000');
  const manifest = path.join(stream, 'stream.json');
  const media = path.join(stream, 'clip.mov');
  const timeline = path.join(source, 'Original.SCTimeline');
  await fs.mkdir(stream, { recursive: true });
  await fs.writeFile(path.join(video, 'video.json'), '{"id":"video"}');
  const writeSegments = async (offset: number) =>
    fs.writeFile(
      manifest,
      JSON.stringify({
        id: 'stream',
        name: 'Main',
        segments: [{ fileName: 'clip.mov', offset }],
      }),
    );
  await writeSegments(0);
  await fs.writeFile(media, 'synthetic-video');
  const raw = JSON.stringify({
    timeline: {
      uniqueId: 'timeline',
      packagePath: '/not-a-media-source',
      rows: [
        {
          rowNum: 0,
          name: '空行',
          color: '#123456',
          uniqueId: 'empty',
          instances: [],
        },
        {
          rowNum: 1,
          name: '攻撃',
          color: '#ABCDEF',
          uniqueId: 'row',
          instances: [
            {
              uniqueId: 'clip',
              startTime: 1.125,
              endTime: 2.875,
              labels: [{ group: '方向', name: '左' }],
              notes: 'メモ',
            },
          ],
        },
      ],
    },
  });
  await fs.writeFile(timeline, raw);
  return {
    request: {
      source,
      directory,
      packageName: 'Copy',
      expectedFingerprint: (await previewNativeSportscodePackage(source))
        .fingerprint,
    },
    timeline,
    raw,
    media,
    manifest,
    writeSegments,
  };
};

it('copies a native single-stream package without XML, retaining rows and clip metadata', async () => {
  const { request, timeline, raw, media } = await nativeFixture();
  const before = await fs.readFile(media);
  const result = await importNativeSportscodePackage(request);
  expect(vi.mocked(createPackage).mock.calls[0]?.[3]).toMatchObject({
    sportscodeImport: {
      format: 'native-scvideo',
      timelineName: 'Original.SCTimeline',
    },
  });
  expect(JSON.parse(await fs.readFile(result.timelinePath, 'utf8'))).toEqual({
    version: 2,
    rows: [
      { id: 'empty', name: '空行', color: '#123456' },
      { id: 'row', name: '攻撃', color: '#ABCDEF' },
    ],
    instances: [
      {
        id: 'clip',
        actionName: '攻撃',
        startTime: 1.125,
        endTime: 2.875,
        memo: 'メモ',
        labels: [{ group: '方向', name: '左' }],
      },
    ],
  });
  expect(await fs.readFile(timeline, 'utf8')).toBe(raw);
  expect(await fs.readFile(media)).toEqual(before);
});

it('requires explicit confirmation before copying a muted Sportscode source', async () => {
  const { request, manifest } = await nativeFixture();
  const original = JSON.parse(await fs.readFile(manifest, 'utf8'));
  const raw = JSON.stringify({ ...original, isAudioMuted: true });
  await fs.writeFile(manifest, raw);
  const { fingerprint, snapshot } = await previewNativeSportscodePackage(
    request.source,
  );
  expect(snapshot.streams[0]?.sourceAudioMuted).toBe(true);
  const candidate = { ...request, expectedFingerprint: fingerprint };
  await expect(importNativeSportscodePackage(candidate)).rejects.toThrow(
    'ミュート',
  );
  expect(createPackage).not.toHaveBeenCalled();
  await importNativeSportscodePackage({
    ...candidate,
    acceptOriginalAudio: true,
  });
  expect(vi.mocked(createPackage).mock.calls[0]?.[3]).toMatchObject({
    sportscodeImport: { sourceAudioMuted: true },
  });
  expect(await fs.readFile(manifest, 'utf8')).toBe(raw);
});

it('rejects nonzero offsets, destinations inside the original and source changes during copying', async () => {
  const { request, timeline, manifest, writeSegments } = await nativeFixture();
  await writeSegments(1.5);
  await expect(importNativeSportscodePackage(request)).rejects.toThrow('0秒');
  expect(createPackage).not.toHaveBeenCalled();
  await writeSegments(0);
  await expect(
    importNativeSportscodePackage({ ...request, directory: request.source }),
  ).rejects.toThrow('パッケージの外');
  expect(createPackage).not.toHaveBeenCalled();
  const stage = vi.mocked(createPackage).getMockImplementation()!;
  vi.mocked(createPackage).mockImplementationOnce(async (...args) => {
    const output = await stage(...args);
    await fs.appendFile(manifest, '\n');
    return output;
  });
  await expect(importNativeSportscodePackage(request)).rejects.toThrow('変更');
  expect(await fs.readdir(request.directory)).toEqual(['Original.SCVideo']);
  await expect(fs.stat(timeline)).resolves.toBeDefined();
});

it('discards the staged package when the movie no longer matches the working revision', async () => {
  const { request, media } = await nativeFixture();
  const bytes = await fs.readFile(media);
  await expect(
    importNativeSportscodePackage(request, async () => false),
  ).rejects.toThrow('変更');
  expect(await fs.readdir(request.directory)).toEqual(['Original.SCVideo']);
  expect(await fs.readFile(media)).toEqual(bytes);
});

const legacyFixture = async (): Promise<SportscodeImportRequest> => {
  const request = await fixture();
  request.xmlPath = path.join(request.directory, 'legacy.TLCodes');
  await fs.writeFile(
    request.xmlPath,
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
      '<plist version="1.0"><dict><key>movie_duration_seconds</key><real>60.0</real></dict></plist>',
  );
  request.xmlSha256 = (await readSportscodeXmlSource(request.xmlPath)).sha256;
  request.legacyTimelineDurationSeconds = 60;
  request.document.instances[0].labels = [];
  return request;
};
it('recognizes legacy plist without resolving the declaration; verifies duration and preserves the source', async () => {
  const request = await legacyFixture();
  const original = await fs.readFile(request.xmlPath);
  const source = await readSportscodeXmlSource(request.xmlPath);
  expect(source.format).toBe('legacy-tlcodes');
  expect(source.text).not.toContain('DOCTYPE');
  expect(source.sha256).toBe(request.xmlSha256);
  const result = await importSportscodePackage(request);
  expect(JSON.parse(await fs.readFile(result.timelinePath, 'utf8'))).toEqual(
    request.document,
  );
  expect(await fs.readFile(request.xmlPath)).toEqual(original);
  const args = vi.mocked(createPackage).mock.calls[0];
  expect(args[3]).toMatchObject({
    sportscodeImport: {
      format: 'legacy-tlcodes',
      timelineName: 'legacy.TLCodes',
      reportedDurationSeconds: 60,
      timelineSha256: source.sha256,
    },
  });
});
it('prevents wrong-length footage, unsupported correction and arbitrary header content', async () => {
  const request = await legacyFixture();
  expect(isSportscodeImportRequest({ ...request, offsetSeconds: 1 })).toBe(
    false,
  );
  expect(
    isSportscodeImportRequest({
      ...request,
      legacyTimelineDurationSeconds: undefined,
    }),
  ).toBe(false);
  await expect(
    importSportscodePackage({
      ...request,
      legacyTimelineDurationSeconds: 61,
    }),
  ).rejects.toThrow('旧タイムラインの記録');
  expect(
    (await fs.readdir(request.directory)).filter(
      (p) => p.endsWith('.stpkg') || p.startsWith('.sportaglytics-import-'),
    ),
  ).toEqual([]);
  await fs.writeFile(
    request.xmlPath,
    '<!DOCTYPE plist SYSTEM "https://example.invalid/"><plist version="1.0"><dict/></plist>',
  );
  await expect(readSportscodeXmlSource(request.xmlPath)).rejects.toThrow(
    '未対応のXML宣言',
  );
});

const addSecondAngle = async (
  source: string,
  options: { offset?: number; muted?: boolean; undeclared?: boolean } = {},
) => {
  const folder = path.join(source, 'Video', 'Stream0001');
  const media = path.join(folder, 'side.mp4');
  await fs.mkdir(folder);
  await fs.writeFile(media, 'synthetic-from-the-sideline');
  await fs.writeFile(
    path.join(folder, 'stream.json'),
    JSON.stringify({
      id: 'sideline',
      name: 'サイド映像',
      segments: options.undeclared
        ? []
        : [{ fileName: 'side.mp4', offset: options.offset ?? 0 }],
      isAudioMuted: options.muted ?? false,
    }),
  );
  return media;
};

it('copies both declared zero-offset angles without XML and preserves their order, bytes and timeline', async () => {
  const { request, media: primary, timeline, raw } = await nativeFixture();
  const second = await addSecondAngle(request.source);
  const preview = await previewNativeSportscodePackage(request.source);
  const result = await importNativeSportscodePackage({
    ...request,
    expectedFingerprint: preview.fingerprint,
  });
  expect(
    result.angles.map(({ name, role, clips }) => [
      name,
      role,
      clips[0].timelineStartSeconds,
    ]),
  ).toEqual([
    ['Main', 'primary', 0],
    ['サイド映像', 'secondary', 0],
  ]);
  expect(await fs.readFile(result.angles[0].absolutePath)).toEqual(
    await fs.readFile(primary),
  );
  expect(await fs.readFile(result.angles[1].absolutePath)).toEqual(
    await fs.readFile(second),
  );
  const document = JSON.parse(await fs.readFile(result.timelinePath, 'utf8'));
  expect(document.instances[0]).toMatchObject({
    id: 'clip',
    startTime: 1.125,
    endTime: 2.875,
    labels: [{ group: '方向', name: '左' }],
  });
  expect(await fs.readFile(timeline, 'utf8')).toBe(raw);
});

it.each([{ offset: 0.5 }, { undeclared: true }])(
  'does not infer an unproven common start: %j',
  async (options) => {
    const { request } = await nativeFixture();
    await addSecondAngle(request.source, options);
    await expect(
      previewNativeSportscodePackage(request.source),
    ).rejects.toThrow('開始位置0秒');
    expect(createPackage).not.toHaveBeenCalled();
  },
);

it('identifies interrupted angles without collapsing segments or assuming offset units', async () => {
  const { request, timeline, media, manifest } = await nativeFixture();
  const side = await addSecondAngle(request.source);
  const folder = path.dirname(side);
  const sideManifest = path.join(folder, 'stream.json');
  const restart = path.join(folder, 'restart.mp4');
  await fs.writeFile(restart, 'synthetic-restart');
  await expect(previewNativeSportscodePackage(request.source)).rejects.toThrow(
    'アングル2（区間に指定されていない映像あり）',
  );
  await fs.writeFile(
    sideManifest,
    JSON.stringify({
      id: 'sideline',
      name: 'private angle',
      segments: [
        { fileName: 'side.mp4', offset: 123 },
        { fileName: 'restart.mp4', offset: 567 },
      ],
    }),
  );
  const files = [timeline, media, manifest, side, restart, sideManifest];
  const snapshot = () => Promise.all(files.map((file) => fs.readFile(file)));
  const original = await snapshot();
  const message =
    'アングル2（分割映像2区間、ゼロ以外のオフセット）の配置を復元できません。全アングルに開始位置0秒が明示された連続映像が1本ずつ必要です。';
  await expect(previewNativeSportscodePackage(request.source)).rejects.toThrow(
    new Error(message),
  );
  await expect(importNativeSportscodePackage(request)).rejects.toThrow(
    new Error(message),
  );
  expect(createPackage).not.toHaveBeenCalled();
  expect(await snapshot()).toEqual(original);
  expect(await fs.readdir(request.directory)).toEqual(['Original.SCVideo']);
});

it('rejects two interrupted streams even when one offset sequence increases', async () => {
  const { request, timeline, media, manifest } = await nativeFixture();
  const side = await addSecondAngle(request.source);
  const files = [timeline, media, side, path.join(request.source, 'Video', 'video.json')];
  const end = 24;
  const document = JSON.parse(await fs.readFile(timeline, 'utf8'));
  document.timeline.rows[1].instances[0].endTime = end;
  await fs.writeFile(timeline, JSON.stringify(document));
  // Invented raw values, not measured seconds. Treating these as absolute
  // starts with hypothetical 5 s clips would overlap and truncate the tag.
  for (const [original, metadata, offsets] of [
    [media, manifest, [7, 2]],
    [side, path.join(path.dirname(side), 'stream.json'), [0, 0.25]],
  ] as const) {
    const restart = path.join(path.dirname(original), 'restart.mp4');
    await fs.writeFile(restart, 'synthetic-second-segment');
    const stream = JSON.parse(await fs.readFile(metadata, 'utf8'));
    stream.segments = [original, restart].map((file, i) => ({
      fileName: path.basename(file), offset: offsets[i],
    }));
    await fs.writeFile(metadata, JSON.stringify(stream));
    files.push(metadata, restart);
  }
  const snapshot = () => Promise.all(files.map(file => fs.readFile(file)));
  const before = await snapshot();
  const reason = /アングル1（分割映像2区間、ゼロ以外のオフセット）、アングル2（分割映像2区間、ゼロ以外のオフセット）/;
  await expect(previewNativeSportscodePackage(request.source)).rejects.toThrow(reason);
  await expect(importNativeSportscodePackage(request)).rejects.toThrow(reason);
  expect(createPackage).not.toHaveBeenCalled();
  expect(await snapshot()).toEqual(before);
  expect(await fs.readdir(request.directory)).toEqual(['Original.SCVideo']);
});

it('requires audio consent even when only the second angle is muted', async () => {
  const { request } = await nativeFixture();
  await addSecondAngle(request.source, { muted: true });
  const preview = await previewNativeSportscodePackage(request.source);
  expect(preview.sourceAudioMuted).toBe(true);
  await expect(
    importNativeSportscodePackage({
      ...request,
      expectedFingerprint: preview.fingerprint,
    }),
  ).rejects.toThrow('ミュート');
  expect(createPackage).not.toHaveBeenCalled();
});

it('rejects a partial copy if the second angle is shorter than a tagged instance', async () => {
  const { request } = await nativeFixture();
  await addSecondAngle(request.source);
  const preview = await previewNativeSportscodePackage(request.source);
  const stage = vi.mocked(createPackage).getMockImplementation()!;
  vi.mocked(createPackage).mockImplementationOnce(async (...args) => {
    const output = await stage(...args);
    output.angles[1].clips[0].durationSeconds = 2;
    return output;
  });
  await expect(
    importNativeSportscodePackage({
      ...request,
      expectedFingerprint: preview.fingerprint,
    }),
  ).rejects.toThrow('映像の長さ');
  expect(await fs.readdir(request.directory)).toEqual(['Original.SCVideo']);
});

it('aborts a retained copy when a scene in an inactive timeline exceeds the video duration', async () => {
  const { request, timeline, raw } = await nativeFixture();
  const name = path.basename(timeline);
  const other = 'Second.SCTimeline';
  const parsed = JSON.parse(raw);
  parsed.timeline.rows[1].instances[0].endTime = 600;
  await fs.writeFile(path.join(request.source, other), JSON.stringify(parsed));
  const selected = await previewNativeSportscodePackage(request.source, name);
  await expect(
    importNativeSportscodePackage({
      ...request,
      timelineName: name,
      retainTimelines: [name, 'Changed.SCTimeline'],
      expectedFingerprint: selected.fingerprint,
    }),
  ).rejects.toThrow('一覧');
  expect(createPackage).not.toHaveBeenCalled();
  await expect(
    importNativeSportscodePackage({
      ...request,
      timelineName: name,
      retainTimelines: [name, other].sort(),
      expectedFingerprint: selected.fingerprint,
    }),
  ).rejects.toThrow('映像の長さ');
  expect(await fs.readdir(request.directory)).toEqual(['Original.SCVideo']);
  expect(await fs.readFile(timeline, 'utf8')).toBe(raw);
});

it('imports only the explicitly selected timeline and binds the chosen file to the preview', async () => {
  const { request, timeline, raw } = await nativeFixture();
  const chosenName = 'Second.SCTimeline';
  const alternative = path.join(request.source, chosenName);
  const parsed = JSON.parse(raw);
  parsed.timeline.uniqueId = 'second-timeline';
  parsed.timeline.rows[1].name = '反則';
  parsed.timeline.rows[1].instances[0].notes = '選択した方のメモ';
  const otherRaw = JSON.stringify(parsed);
  await fs.writeFile(alternative, otherRaw);
  await expect(previewNativeSportscodePackage(request.source)).rejects.toThrow(
    '1件を選',
  );
  await expect(
    previewNativeSportscodePackage(request.source, '../Second.SCTimeline'),
  ).rejects.toThrow('直下');
  const selected = await previewNativeSportscodePackage(
    request.source,
    chosenName,
  );
  const first = await previewNativeSportscodePackage(
    request.source,
    path.basename(timeline),
  );
  expect(selected.fingerprint).not.toBe(first.fingerprint);
  await expect(
    importNativeSportscodePackage({
      ...request,
      timelineName: path.basename(timeline),
      expectedFingerprint: selected.fingerprint,
    }),
  ).rejects.toThrow('変更');
  expect(createPackage).not.toHaveBeenCalled();
  const result = await importNativeSportscodePackage({
    ...request,
    timelineName: chosenName,
    expectedFingerprint: selected.fingerprint,
  });
  const converted = JSON.parse(await fs.readFile(result.timelinePath, 'utf8'));
  expect(converted.instances).toEqual([
    expect.objectContaining({ actionName: '反則', memo: '選択した方のメモ' }),
  ]);
  expect(await fs.readFile(alternative, 'utf8')).toBe(otherRaw);
  expect(await fs.readFile(timeline, 'utf8')).toBe(raw);
});

it('imports a standalone SCTimeline from its source bytes and only the explicitly selected movie', async () => {
  const request = await fixture();
  request.xmlPath = path.join(request.directory, 'Fixture.SCTimeline');
  const text = JSON.stringify({
    timeline: {
      uniqueId: 'timeline-a',
      packagePath: 'file:///unavailable.SCVideo',
      rows: [
        {
          rowNum: 0,
          uniqueId: 'empty-row',
          name: 'Empty',
          color: '#123456',
          instances: [],
        },
      ],
    },
  });
  await fs.writeFile(request.xmlPath, text);
  const source = await readSportscodeXmlSource(request.xmlPath);
  expect(source.format).toBe('native-sctimeline');
  request.xmlSha256 = source.sha256;
  expect(isSportscodeImportRequest({ ...request, offsetSeconds: 1 })).toBe(
    false,
  );
  const result = await importSportscodePackage(request);
  expect(JSON.parse(await fs.readFile(result.timelinePath, 'utf8'))).toEqual({
    version: 2,
    rows: [{ id: 'empty-row', name: 'Empty', color: '#123456' }],
    instances: [],
  });
  expect(vi.mocked(createPackage).mock.calls[0][3]).toMatchObject({
    sportscodeImport: {
      format: 'native-sctimeline',
      timelineName: 'Fixture.SCTimeline',
      timelineSha256: source.sha256,
    },
  });
  expect(await fs.readFile(request.xmlPath, 'utf8')).toBe(text);
});

it('checks all disconnected timelines against the selected movie and keeps a partial copy out of the destination', async () => {
  const request = await fixture();
  const { request: native, timeline, raw, media } = await nativeFixture();
  const active = path.basename(timeline);
  const other = 'Second.SCTimeline';
  const alternate = path.join(native.source, other);
  await fs.writeFile(alternate, raw);
  const recovery = {
    ...request,
    xmlPath: timeline,
    xmlSha256: (await readSportscodeXmlSource(timeline)).sha256,
    retainTimelines: [active, other],
  };
  for (const invalid of [
    [active, active],
    [active, '../Other.SCTimeline'],
    [other],
  ]) {
    expect(
      isSportscodeImportRequest({ ...recovery, retainTimelines: invalid }),
    ).toBe(false);
  }
  expect(
    isSportscodeImportRequest({ ...request, retainTimelines: [active, other] }),
  ).toBe(false);
  await expect(importSportscodePackage(recovery)).rejects.toThrow(
    '映像情報が変更',
  );
  // A declared single stream with a missing file is also a supported recovery entry.
  await fs.unlink(media);
  await expect(
    importSportscodePackage({
      ...recovery,
      retainTimelines: [active, 'Removed.SCTimeline'],
    }),
  ).rejects.toThrow('一覧');
  expect(createPackage).not.toHaveBeenCalled();
  const before = await fs.readdir(request.directory);
  const longer = JSON.parse(raw);
  longer.timeline.rows[1].instances[0].endTime = 61;
  await fs.writeFile(alternate, JSON.stringify(longer));
  await expect(importSportscodePackage(recovery)).rejects.toThrow('映像の長さ');
  expect(await fs.readdir(request.directory)).toEqual(before);
  await fs.writeFile(alternate, raw);
  const stage = vi.mocked(createPackage).getMockImplementation()!;
  vi.mocked(createPackage).mockImplementationOnce(async (...args) => {
    const built = await stage(...args);
    await fs.writeFile(alternate, raw.replace('メモ', '別メモ'));
    return built;
  });
  await expect(importSportscodePackage(recovery)).rejects.toThrow(
    '元ファイルが変更',
  );
  expect(await fs.readdir(request.directory)).toEqual(before);
  expect(await fs.readFile(timeline, 'utf8')).toBe(raw);
});
