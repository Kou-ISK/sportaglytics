import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { importSportscodeDraft } from './importDraft';

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  userData: vi.fn(),
  message: vi.fn(),
}));
vi.mock('electron', () => ({
  app: { getPath: mocks.userData },
  dialog: { showMessageBox: mocks.message },
}));
vi.mock('./readInspection', () => ({ readNativeDraft: mocks.read }));
vi.mock('./workerPath', () => ({
  getInspectionWorkerPath: () => '/worker.js',
}));
const parent = { isDestroyed: () => false } as Electron.BrowserWindow;
let home: string, source: string;
const draft = { version: 4, layout: { name: 'Synthetic' } };
beforeEach(async () => {
  vi.resetAllMocks();
  home = await fs.mkdtemp(join(tmpdir(), 'native-working-'));
  source = join(home, 'Original.CWcode2SC');
  await fs.writeFile(source, 'original');
  mocks.userData.mockReturnValue(join(home, 'Profile'));
  mocks.read.mockImplementation(async (path: string) => ({
    result: draft,
    digest: createHash('sha256')
      .update(await fs.readFile(path))
      .digest('hex'),
  }));
});
afterEach(async () => {
  await fs.rm(home, { recursive: true, force: true });
});

it('reopens saved work from its original, including a second simultaneous open', async () => {
  const [first, second] = await Promise.all([
    importSportscodeDraft(parent, source),
    importSportscodeDraft(parent, source),
  ]);
  expect(first?.codeWindow).toEqual(draft);
  expect(second).toEqual(first);
  const edited = { ...draft, layout: { name: 'Saved edit' } };
  await fs.writeFile(first!.filePath, JSON.stringify(edited));
  expect((await importSportscodeDraft(parent, source))?.codeWindow).toEqual(
    edited,
  );
  expect(await fs.readdir(home)).toEqual(['Original.CWcode2SC', 'Profile']);
  expect(await fs.readFile(source, 'utf8')).toBe('original');
  expect(mocks.message).not.toHaveBeenCalled();
});

it('isolates distinct paths and revisions and preserves older saved work', async () => {
  const first = await importSportscodeDraft(parent, source);
  const other = join(home, 'sub', 'Original.CWcode2SC');
  await fs.mkdir(join(home, 'sub'));
  await fs.copyFile(source, other);
  expect((await importSportscodeDraft(parent, other))?.filePath).not.toBe(
    first!.filePath,
  );
  await fs.writeFile(source, 'updated original');
  expect((await importSportscodeDraft(parent, source))?.filePath).not.toBe(
    first!.filePath,
  );
  expect(JSON.parse(await fs.readFile(first!.filePath, 'utf8'))).toEqual(draft);
});

it('preserves damaged work and reports an error without leaking contents', async () => {
  const first = await importSportscodeDraft(parent, source);
  await fs.writeFile(first!.filePath, 'incomplete');
  expect(await importSportscodeDraft(parent, source)).toBeNull();
  expect(await fs.readFile(first!.filePath, 'utf8')).toBe('incomplete');
  mocks.read.mockRejectedValueOnce(new Error('private path'));
  expect(await importSportscodeDraft(parent, source)).toBeNull();
  expect(JSON.stringify(mocks.message.mock.calls)).not.toContain(
    'private path',
  );
  expect(await fs.readFile(source, 'utf8')).toBe('original');
});

it('rejects a stale save from the other package window and retains the newer edit', async () => {
  const { saveCodeWindowRevision } = await import('./workingRevision');
  const second = { isDestroyed: () => false } as Electron.BrowserWindow;
  const first = await importSportscodeDraft(parent, source);
  await importSportscodeDraft(second, source);
  const file = first!.filePath;
  expect(await saveCodeWindowRevision(parent, file, '{"edit":1}')).toBe(true);
  await importSportscodeDraft(second, source, file); // duplicate OS delivery, editor still holds its earlier view
  expect(await saveCodeWindowRevision(second, file, '{"stale":2}')).toBe(false);
  expect(await fs.readFile(file, 'utf8')).toBe('{"edit":1}');
});
