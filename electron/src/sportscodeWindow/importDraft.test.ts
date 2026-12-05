import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { importSportscodeDraft } from './importDraft';

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  message: vi.fn(),
  save: vi.fn(),
}));
vi.mock('electron', () => ({
  dialog: { showMessageBox: mocks.message, showSaveDialog: mocks.save },
}));
vi.mock('./readInspection', () => ({ readNativeDraft: mocks.read }));
vi.mock('./workerPath', () => ({
  getInspectionWorkerPath: () => '/worker.js',
}));

let home: string;
let source: string;
let target: string;
const draft = { version: 4, layout: { name: 'Synthetic import' } };
const parent = { isDestroyed: () => false } as Electron.BrowserWindow;

beforeEach(async () => {
  vi.resetAllMocks();
  home = await fs.mkdtemp(join(tmpdir(), 'stg-import-draft-'));
  source = join(home, 'Original.CWcode2SC');
  target = join(home, 'Editable.stcw');
  await fs.writeFile(source, 'original');
  mocks.read.mockResolvedValue(draft);
  mocks.message.mockResolvedValue({ response: 1 });
  mocks.save.mockResolvedValue({ filePath: target });
});

afterEach(async () => {
  expect(await fs.readFile(source, 'utf8')).toBe('original');
  expect(
    (await fs.readdir(home)).some((name) => name.endsWith('.writing')),
  ).toBe(false);
  await fs.rm(home, { recursive: true, force: true });
});

it('only opens a fresh, fully saved editing copy after confirmation', async () => {
  expect(await importSportscodeDraft(parent, source)).toEqual({
    codeWindow: draft,
    filePath: target,
  });
  expect(mocks.read).toHaveBeenCalledWith(source, '/worker.js', 'Original');
  expect(mocks.message.mock.calls[0][1].defaultId).toBe(0);
  expect(JSON.parse(await fs.readFile(target, 'utf8'))).toEqual(draft);
});

it('cancels before save without touching the original or creating a copy', async () => {
  mocks.message.mockResolvedValueOnce({ response: 0 });
  expect(await importSportscodeDraft(parent, source)).toBeNull();
  expect(mocks.save).not.toHaveBeenCalled();
  expect(await fs.readdir(home)).toEqual(['Original.CWcode2SC']);
});

it('cancels at Save As without creating a copy', async () => {
  mocks.save.mockResolvedValueOnce({ canceled: true, filePath: target });
  expect(await importSportscodeDraft(parent, source)).toBeNull();
  expect(await fs.readdir(home)).toEqual(['Original.CWcode2SC']);
});

it('does not reuse an existing result or let an alias replace the original', async () => {
  await fs.link(source, target);
  expect(await importSportscodeDraft(parent, source)).toBeNull();
  expect(await fs.readFile(target, 'utf8')).toBe('original');
  expect(mocks.message.mock.lastCall?.[1].detail).toContain('すでにあります');
});

it('cannot save with the source extension even if the chooser returns it', async () => {
  mocks.save.mockResolvedValueOnce({ filePath: source });
  expect(await importSportscodeDraft(parent, source)).toBeNull();
  expect(await fs.readdir(home)).toEqual(['Original.CWcode2SC']);
});

it('does not show the original payload or error path on failed decoding', async () => {
  mocks.read.mockRejectedValueOnce(new Error('private script and pathname'));
  expect(await importSportscodeDraft(parent, source)).toBeNull();
  expect(mocks.save).not.toHaveBeenCalled();
  expect(JSON.stringify(mocks.message.mock.calls)).not.toContain(
    'private script and pathname',
  );
});

it('publishes exactly one full copy when two requests choose the same new filename', async () => {
  const results = await Promise.all([
    importSportscodeDraft(parent, source),
    importSportscodeDraft(parent, source),
  ]);
  expect(results.filter(Boolean)).toHaveLength(1);
  expect(JSON.parse(await fs.readFile(target, 'utf8'))).toEqual(draft);
});

it('returns the same JSON shape on first open as on reopen', async () => {
  mocks.read.mockResolvedValueOnce({
    version: 4,
    layout: { ...draft.layout, optional: undefined },
  });
  const result = await importSportscodeDraft(parent, source);
  expect(result?.codeWindow).toEqual(draft);
  expect(result?.codeWindow.layout).not.toHaveProperty('optional');
  expect(result?.codeWindow).toEqual(
    JSON.parse(await fs.readFile(target, 'utf8')),
  );
});
