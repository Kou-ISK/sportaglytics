import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  pick: vi.fn(),
  message: vi.fn(),
  read: vi.fn(),
  open: vi.fn(),
  load: vi.fn(),
  created: vi.fn(),
  show: vi.fn(),
  focus: vi.fn(),
}));
vi.mock('electron', () => ({
  app: { getAppPath: () => '/app/resources/app.asar' },
  dialog: { showOpenDialog: mocks.pick, showMessageBox: mocks.message },
  BrowserWindow: class {
    constructor(opts: unknown) {
      mocks.created(opts);
    }
    removeMenu = () => {};
    on = () => {};
    isDestroyed = () => false;
    loadURL = mocks.load;
    webContents = { setWindowOpenHandler: mocks.open, on: vi.fn() };
    show = mocks.show;
    focus = mocks.focus;
  },
}));
vi.mock('./readInspection', () => ({ readInspection: mocks.read }));
import { openSportscodeInspection } from './openInspection';
beforeEach(() => {
  vi.clearAllMocks();
});
describe('native command', () => {
  it('keeps cancel and unsupported files out of the editable window', async () => {
    mocks.pick.mockResolvedValueOnce({ canceled: true, filePaths: [] });
    await openSportscodeInspection();
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.created).not.toHaveBeenCalled();
    mocks.pick.mockResolvedValueOnce({
      canceled: false,
      filePaths: ['/private/invalid.CWcode2SC'],
    });
    mocks.read.mockRejectedValueOnce(new Error('未対応の形式です。'));
    await openSportscodeInspection();
    expect(mocks.message).toHaveBeenCalled();
    expect(mocks.created).not.toHaveBeenCalled();
  });
  it('opens an isolated static result with no scripts, preload, remote pages, or editing commands', async () => {
    mocks.pick.mockResolvedValueOnce({
      canceled: false,
      filePaths: ['/private/Example.CWcode2SC'],
    });
    mocks.read.mockResolvedValueOnce({
      buttons: [],
      links: [],
      references: [],
      duplicateIds: [],
    });
    await openSportscodeInspection();
    expect(mocks.read).toHaveBeenCalledWith(
      '/private/Example.CWcode2SC',
      join(
        '/app/resources/app.asar.unpacked',
        'build/electron/src/sportscodeWindow/inspectionWorker.js',
      ),
    );
    const opts = mocks.created.mock.calls[0][0];
    expect(opts.webPreferences).toMatchObject({
      sandbox: true,
      javascript: false,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    });
    expect(opts.webPreferences).not.toHaveProperty('preload');
    expect(mocks.load.mock.calls[0][0]).toMatch(/^data:text\/html;base64,/);
    expect(mocks.open.mock.calls[0][0]()).toEqual({ action: 'deny' });
    expect(mocks.show).toHaveBeenCalled();
  });
});
