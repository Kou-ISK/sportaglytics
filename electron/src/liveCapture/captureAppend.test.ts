import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createCapturePackage } from './capturePackage';
import { prepareCaptureAppend } from './captureAppend';

vi.mock('../mediaReferences/packageLocationRegistry', () => ({
  registerPackageLocation: vi.fn(),
}));

let folder = '';
let root = '';
const manifest = (dir: string) => join(dir, '.metadata/config.json');
const timeline = (dir: string) => join(dir, 'timeline.json');
const empty = { version: 2, rows: [], instances: [] };
const makeRecording = async (dir: string, id = randomUUID(), audio = false) => {
  await createCapturePackage(dir, false);
  const angle = randomUUID();
  const relativePath = 'media/' + angle + '/take-0/segment-000000.mp4';
  const file = join(dir, relativePath);
  await fs.mkdir(join(dir, 'media', angle, 'take-0'), { recursive: true });
  const bytes = Buffer.from(
    '0000000c6176634301640028' + (audio ? '000000086d703461' : ''),
    'hex',
  );
  await fs.writeFile(file, bytes);
  await fs.writeFile(
    join(dir, 'media', angle, 'take-0/segments.csv'),
    'segment-000000.mp4,0.125,2.125\n',
  );
  const config = {
    packageFormatVersion: 1,
    primaryAngleId: angle,
    tightViewPath: relativePath,
    liveCapture: { id, version: 1, phase: 'completed', name: 'Synthetic' },
    other: { retain: true },
    angles: [
      {
        id: angle,
        name: 'Main',
        role: 'primary',
        sourceKind: 'local',
        playbackFormat: 'fragmented-mp4',
        relativePath,
        clips: [
          {
            id: angle + '-1-000000',
            sourceKind: 'local',
            relativePath,
            timelineStartSeconds: 0.125,
            durationSeconds: 2,
            gapBeforeSeconds: 0,
          },
        ],
      },
    ],
  };
  await fs.writeFile(manifest(dir), JSON.stringify(config));
  return { config, file, bytes };
};
beforeEach(async () => {
  folder = await fs.mkdtemp(join(await fs.realpath(tmpdir()), 'append-unit-'));
  root = join(folder, 'Match.stpkg');
});
afterEach(async () => {
  await fs.rm(folder, { recursive: true, force: true });
});

it('appends at the old end while preserving unrelated metadata, identity, notes and old bytes', async () => {
  const prior = await makeRecording(root);
  const note = JSON.stringify({
    ...empty,
    instances: [
      {
        id: 'old',
        actionName: 'Phase',
        startTime: 1,
        endTime: 2,
        memo: 'Keep',
      },
    ],
  });
  await fs.writeFile(timeline(root), note);
  const transaction = await prepareCaptureAppend(root);
  const next = await makeRecording(transaction.stage);
  await transaction.bind(next.config.liveCapture.id);
  await transaction.commit(() => true);
  const updated = JSON.parse(await fs.readFile(manifest(root), 'utf8'));
  const clips = updated.angles[0].clips;
  expect(clips).toHaveLength(2);
  expect(clips[1].timelineStartSeconds).toBe(2.125);
  expect(clips[1].id).not.toBe(clips[0].id);
  expect(await fs.readFile(join(root, clips[1].relativePath))).toEqual(
    next.bytes,
  );
  expect(await fs.readFile(prior.file)).toEqual(prior.bytes);
  expect(await fs.readFile(timeline(root), 'utf8')).toBe(note);
  clips.pop();
  expect(updated).toEqual(prior.config);
  await expect(fs.stat(transaction.stage)).rejects.toMatchObject({
    code: 'ENOENT',
  });
});

it.each([
  'cancel',
  'audio',
  'timeline',
  'stage-edited',
  'stage-swapped',
  'wrong-session',
  'old-media',
])(
  'rejects %s without publishing or deleting recovery media',
  async (reason) => {
    const old = await makeRecording(root);
    const txn = await prepareCaptureAppend(root);
    const next = await makeRecording(
      txn.stage,
      randomUUID(),
      reason === 'audio',
    );
    await txn.bind(
      reason === 'wrong-session' ? randomUUID() : next.config.liveCapture.id,
    );
    if (reason === 'timeline') await fs.appendFile(timeline(root), ' ');
    if (reason === 'stage-edited')
      await fs.appendFile(timeline(txn.stage), ' ');
    if (reason === 'old-media') await fs.appendFile(old.file, ' ');
    if (reason === 'stage-swapped') {
      await fs.rename(txn.stage, txn.stage + '.saved');
      await makeRecording(txn.stage, next.config.liveCapture.id);
    }
    await expect(txn.commit(() => reason !== 'cancel')).rejects.toThrow();
    expect(await fs.readFile(manifest(root), 'utf8')).toBe(
      JSON.stringify(old.config),
    );
    await expect(fs.stat(manifest(txn.stage))).resolves.toBeDefined();
  },
);
it.each([
  'invalid',
  'imported',
  'multi',
  'traversal',
  'incomplete',
  'broken-timeline',
])('refuses an unsafe destination: %s', async (reason) => {
  const { config } = await makeRecording(root);
  if (reason === 'invalid') config.primaryAngleId = randomUUID();
  if (reason === 'imported') config.angles[0].playbackFormat = 'ordinary';
  if (reason === 'multi') config.angles.push(config.angles[0]);
  if (reason === 'traversal')
    config.angles[0].clips[0].relativePath = '../segment-000000.mp4';
  if (reason === 'incomplete') config.liveCapture.phase = 'recording';
  if (reason === 'broken-timeline')
    await fs.writeFile(timeline(root), '{"version":2}');
  await fs.writeFile(manifest(root), JSON.stringify(config));
  await expect(prepareCaptureAppend(root)).rejects.toThrow();
});
it.skipIf(process.platform === 'win32')('refuses media symlinks', async () => {
  const { file } = await makeRecording(root);
  await fs.rename(file, file + '.saved');
  await fs.symlink(file + '.saved', file);
  await expect(prepareCaptureAppend(root)).rejects.toThrow();
});
