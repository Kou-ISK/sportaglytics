import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { registerCodeWindowHandlers } from './codeWindowHandlers';

const mocks = vi.hoisted(() => ({
  register: vi.fn(),
  choose: vi.fn(),
  sender: vi.fn(),
  open: vi.fn(),
  draft: vi.fn(),
}));
vi.mock('electron', () => ({
  dialog: {
    showMessageBox: vi.fn(),
    showSaveDialog: mocks.choose,
    showOpenDialog: mocks.open,
  },
  ipcMain: { handle: mocks.register },
}));
vi.mock('./windowSenderGuards', () => ({
  getValidatedEventSenderWindow: mocks.sender,
}));
vi.mock('../sportscodeWindow/importDraft', () => ({
  importSportscodeDraft: mocks.draft,
  loadWorkingDraft: async (_owner: unknown, _file: string, text: string) => ({codeWindow:JSON.parse(text)}),
}));
let dir: string;
type Save = (
  event: unknown,
  payload: unknown,
  target?: unknown,
  protectedPaths?: string[],
) => Promise<string | null>;
let save: Save;
let load: (event: unknown, path?: unknown, activeWorkingPath?: string, purpose?:string) => Promise<unknown>;
const payload = { version: 1, layout: { name: 'Synthetic' } };
const original = Buffer.from('synthetic original');
beforeAll(() => {
  registerCodeWindowHandlers({ getMainWindow: () => null });
  save = mocks.register.mock.calls.find(
    ([event]) => event === 'code-window:save-file',
  )![1];
  load = mocks.register.mock.calls.find(
    ([event]) => event === 'code-window:load-file',
  )![1];
});
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stg-save-test-'));
  mocks.choose.mockReset();
  mocks.open.mockReset();
  mocks.draft.mockReset();
  mocks.sender.mockReturnValue({ isDestroyed: () => false });
});
afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(dir, { recursive: true, force: true });
});
it('refuses a direct native or extensionless document path without touching it', async () => {
  for (const name of ['Original.CWcode2SC', 'NoSuffix']) {
    const file = path.join(dir, name);
    await fs.writeFile(file, original);
    expect(await save({}, payload, file)).toBeNull();
    expect(await fs.readFile(file)).toEqual(original);
  }
  expect(mocks.choose).not.toHaveBeenCalled();
});
it('saves the exact native-dialog choice, including upper-case STCW, and can overwrite it', async () => {
  const file = path.join(dir, 'Example.STCW');
  mocks.choose.mockResolvedValue({ filePath: file, canceled: false });
  expect(await save({}, payload)).toBe(file);
  expect(JSON.parse(await fs.readFile(file, 'utf8'))).toEqual(payload);
  expect(await save({}, { ...payload, version: 2 }, file)).toBe(file);
  expect(JSON.parse(await fs.readFile(file, 'utf8')).version).toBe(2);
});
it('asks again before saving a suffixless or unrelated name; cancellation preserves both files', async () => {
  for (const name of ['Existing', 'Original.CWcode2SC']) {
    const file = path.join(dir, name);
    const corrected = file + '.stcw';
    await fs.writeFile(file, original);
    await fs.writeFile(corrected, original);
    mocks.choose
      .mockResolvedValueOnce({ filePath: file, canceled: false })
      .mockResolvedValueOnce({ canceled: true });
    expect(await save({}, payload)).toBeNull();
    expect(mocks.choose.mock.lastCall?.[1].defaultPath).toBe(corrected);
    expect(await fs.readFile(file)).toEqual(original);
    expect(await fs.readFile(corrected)).toEqual(original);
  }
});
it('uses the corrected path only after the chooser returns it', async () => {
  const entered = path.join(dir, 'Example');
  const corrected = entered + '.stcw';
  mocks.choose
    .mockResolvedValueOnce({ filePath: entered })
    .mockResolvedValueOnce({ filePath: corrected });
  expect(await save({}, payload)).toBe(corrected);
  expect(await fs.readdir(dir)).toEqual(['Example.stcw']);
});
it.skipIf(process.platform === 'win32')(
  'never writes through a symlink alias',
  async () => {
    const file = path.join(dir, 'Original.CWcode2SC');
    const link = path.join(dir, 'Alias.stcw');
    await fs.writeFile(file, original);
    await fs.symlink(file, link);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await save({}, payload, link)).toBeNull();
    expect(await fs.readFile(file)).toEqual(original);
    expect((await fs.lstat(link)).isSymbolicLink()).toBe(true);
  },
);
it('replaces the selected hardlinked directory entry without modifying the other name', async () => {
  const file = path.join(dir, 'Original.CWcode2SC');
  const link = path.join(dir, 'Alias.stcw');
  await fs.writeFile(file, original);
  await fs.link(file, link);
  expect(await save({}, payload, link)).toBe(link);
  expect(await fs.readFile(file)).toEqual(original);
  expect(JSON.parse(await fs.readFile(link, 'utf8'))).toEqual(payload);
});
it('preserves the old file if the atomic commit fails', async () => {
  const file = path.join(dir, 'Previous.stcw');
  await fs.writeFile(file, original);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(fs, 'rename').mockRejectedValue(
    Object.assign(new Error('synthetic'), { code: 'EIO' }),
  );
  expect(await save({}, payload, file)).toBeNull();
  expect(await fs.readFile(file)).toEqual(original);
  expect(await fs.readdir(dir)).toEqual(['Previous.stcw']);
});

it('routes only a native selection from the dialog into the importer, not renderer paths', async () => {
  const file = path.join(dir, 'Original.CWCODE2SC');
  const result = {
    filePath: path.join(dir, 'Separate.stcw'),
    codeWindow: { version: 4 },
  };
  mocks.open.mockResolvedValueOnce({ filePaths: [file] });
  mocks.draft.mockResolvedValueOnce(result);
  expect(await load({}, file)).toBeNull();
  expect(mocks.draft).not.toHaveBeenCalled();
  expect(mocks.open).not.toHaveBeenCalled();
  expect(await load({}, undefined, result.filePath)).toEqual({
    ...result,
    nativeSource: true,
  });
  expect(mocks.open.mock.calls[0][1].filters[0].extensions).toEqual([
    'stcw',
    'CWcode2SC',
  ]);
  expect(mocks.draft.mock.calls[0].slice(1)).toEqual([file, result.filePath]);
});

it('rejects Save As onto another open document or its filesystem alias before writing', async () => {
  const used = path.join(dir, 'Busy.stcw');
  const alias = path.join(dir, 'Alias.stcw');
  await fs.writeFile(used, original);
  await fs.link(used, alias);
  for (const filePath of [used, alias]) {
    mocks.choose.mockResolvedValueOnce({ canceled: false, filePath });
    expect(await save({}, payload, undefined, [used])).toBeNull();
    expect(await fs.readFile(filePath)).toEqual(original);
  }
  expect(
    await save({}, payload, path.join(dir, 'New.stcw'), [used]),
  ).toBeTruthy();
});

it('only inspects a palette via a native file selected by its owner, never a direct path or a working copy', async () => {
  await expect(load({}, 'x.CWcode2SC', undefined, 'palette')).resolves.toBeNull();
  await expect(load({}, undefined, 'other', 'palette')).resolves.toBeNull();
  expect(mocks.open).not.toHaveBeenCalled();
  mocks.open.mockResolvedValueOnce({canceled:false,filePaths:['x.stcw']});
  await expect(load({},undefined,undefined,'palette')).resolves.toBeNull();
  expect(mocks.open).toHaveBeenCalledTimes(1);
  expect(mocks.draft).not.toHaveBeenCalled();
});
