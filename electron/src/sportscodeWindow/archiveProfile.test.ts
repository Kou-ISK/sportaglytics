import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { isNativeArchiveProfile } from '../../../src/types/settings/nativeArchiveProfile';
import { makeNativeDraft } from './nativeDraft';
import { inspectSportscodeWindow } from './inspection';
import { inspectionReport } from './inspectionReport';

const fixture = (file: string) =>
  Buffer.from(
    readFileSync(join(__dirname, file + '.synthetic.b64'), 'utf8'),
    'base64',
  );
const profile = (bytes: Buffer) =>
  makeNativeDraft(bytes, 'Anonymous').layout.nativeDraft!.archiveProfile!;

it('preserves typed evidence from both layers and groups identical shapes by original UID', () => {
  const bytes = fixture('archive-profile');
  const before = Buffer.from(bytes);
  const p = profile(bytes);
  expect(isNativeArchiveProfile(p)).toBe(true);
  expect(p).toMatchObject({
    schema: 1,
    envelope: 'nested-keyed-100000',
    outerVersion: 100000,
    innerVersion: 100000,
    payload: 'zlib',
    issues: [],
  });
  expect(p.shapes.find((s) => s.role === 'wrapper')).toMatchObject({
    classes: ['FixtureFamilyA'],
    fields: ['$class:8>d', '973rbp[ag:8>4', "a8p73;'mfv;:0"],
  });
  expect(p.shapes.filter((s) => s.role === 'edge')).toEqual([
    {
      role: 'edge',
      classes: ['SyntheticLink', 'NSObject'],
      fields: [
        '$class:8>d',
        'm_fromButton:8>d',
        'm_toButton:8>d',
        'm_type:8>1',
      ],
      refs: [395, 398, 399, 400, 401, 402, 403, 404, 405],
    },
  ]);
  expect(p.shapes.find((s) => s.role === 'label')?.refs).toHaveLength(12);
  const inspection = inspectSportscodeWindow(bytes);
  expect(inspection.archiveProfile).toEqual(p);
  expect(inspectionReport('Window', inspection)).toContain('SyntheticLink');
  expect(bytes.equals(before)).toBe(true);
  expect(JSON.stringify(p)).not.toMatch(/Category|Direction|D186|P78/);
});

it('keeps a different keyed archiver version separate from the document version and from the product release', () => {
  const bytes = fixture('archive-profile');
  const version = bytes.lastIndexOf(Buffer.from([0x12, 0, 1, 0x86, 0xa0]));
  expect(version).toBeGreaterThan(0);
  bytes.writeUInt32BE(100001, version + 1);
  const p = profile(bytes);
  expect(p.envelope).toBe('unclassified');
  expect(p.outerVersion).toBe(100001);
  expect(p.innerVersion).toBe(100000);
  expect(p.issues).toContain('version');
  expect(makeNativeDraft(bytes, 'Anonymous').version).toBe(4);
});

it('retains readable buttons on missing or malformed optional classes, without copying class payloads or script text', () => {
  const bytes = fixture('label-fans');
  expect(profile(bytes).issues).toContain('missing-class');
  const i = bytes.indexOf('FixtureFamilyA');
  expect(i).toBeGreaterThan(0);
  bytes.write('<invalid>', i);
  const p = profile(bytes);
  expect(p.envelope).toBe('unclassified');
  expect(p.issues).toContain('invalid-class');
  expect(JSON.stringify(p)).not.toContain('invalid>');
  expect(makeNativeDraft(bytes, 'X').layout.buttons).toHaveLength(13);
  const scripts = profile(fixture('push-pair'));
  expect(
    scripts.shapes.find((s) => s.role === 'script')?.refs.length,
  ).toBeGreaterThan(0);
  expect(JSON.stringify(scripts)).not.toMatch(/phase2|PUSH BUTTON|Started/);
});

it('bounds diagnostic data and disallows embedded executable assertions on the profile', () => {
  const p = profile(fixture('archive-profile'));
  for (const patch of [
    { schema: 2 },
    { payload: 'zip' },
    { issues: ['approved'] },
    { runnable: true },
    { outerVersion: -1 },
    { shapes: Array(49).fill(p.shapes[0]) },
    ...[
      { classes: ['<script>'] },
      { fields: ['name=private'] },
      { refs: [0] },
      { refs: Array(14337).fill(1) },
      { meaning: 'activate' },
    ].map((s) => ({ shapes: [{ ...p.shapes[0], ...s }] })),
  ])
    expect(isNativeArchiveProfile({ ...p, ...patch })).toBe(false);
});
