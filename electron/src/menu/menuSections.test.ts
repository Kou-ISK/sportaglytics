import { BrowserWindow } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  send,
  otherSend,
  mainWindow,
  otherWindow,
  auxiliaryWindow,
  openTimelineWindow,
  openPlaylistFile,
  focusPackageSession,
} = vi.hoisted(() => {
  const send = vi.fn();
  const otherSend = vi.fn();
  const window = (id: number, delivery: typeof send) => ({
    id,
    isDestroyed: () => false,
    webContents: { send: delivery, isDestroyed: () => false },
  });
  return {
    send,
    otherSend,
    mainWindow: window(1, send),
    otherWindow: window(2, otherSend),
    auxiliaryWindow: window(3, vi.fn()),
    openTimelineWindow: vi.fn(),
    openPlaylistFile: vi.fn(),
    focusPackageSession: vi.fn(),
  };
});

vi.mock('electron', () => ({
  app: { name: 'SporTagLytics' },
  BrowserWindow: {
    getAllWindows: () => [mainWindow, otherWindow, auxiliaryWindow],
    getFocusedWindow: vi.fn(() => null),
  },
}));
vi.mock('../packageSessionRegistry', () => ({
  focusPackageSession,
  getPackageSessionForWindow: (window: unknown) =>
    window
      ? { mainWindow: window === auxiliaryWindow ? mainWindow : window }
      : null,
}));
vi.mock('../settingsWindow', () => ({
  openSettingsWindow: vi.fn(),
}));
vi.mock('../playlistWindow', () => ({
  createPlaylistWindow: vi.fn(),
  openPlaylistFile,
}));
vi.mock('../analysisWindow', () => ({ openAnalysisWindow: vi.fn() }));
vi.mock('../timelineWindow', () => ({ openTimelineWindow }));
vi.mock('./clipExportMenuAction', () => ({ openClipExportFromMenu: vi.fn() }));
vi.mock('../helpWindow', () => ({ openHelpWindow: vi.fn() }));
vi.mock('./recentPackageMenu', () => ({ buildRecentPackageItems: () => [] }));
vi.mock('./menuWindowActions', () => ({
  openVersionInfoWindow: vi.fn(),
}));

import {
  buildSyncMenuItems,
  buildFileMenuItems,
  buildHelpMenuItems,
  buildWindowMenuItems,
} from './menuSections';

const getSubmenuItems = (
  item: Electron.MenuItemConstructorOptions | undefined,
): Electron.MenuItemConstructorOptions[] => {
  return Array.isArray(item?.submenu) ? item.submenu : [];
};

describe('document menus', () => {
  beforeEach(() => {
    send.mockClear();
    otherSend.mockClear();
    auxiliaryWindow.webContents.send.mockClear();
    openTimelineWindow.mockClear();
    openPlaylistFile.mockClear();
    focusPackageSession.mockClear();
  });

  it('offers a separate inspection action without replacing the editable Code Window command', () => {
    const open = getSubmenuItems(buildFileMenuItems().find(item => item.label === '開く'));
    expect(open.find(item => item.id === 'open-code-window-file')?.label).toBe('コードウィンドウ…');
    expect(open.find(item => item.id === 'inspect-sportscode-window')?.label).toBe('Sportscode コードウィンドウを検査…');
  });

  it('returns from an auxiliary menu to its owning player without selecting another session', () => {
    const action = buildWindowMenuItems().find(
      (item) => item.label === '再生画面を表示',
    );
    expect(action?.click).toBeDefined();
    action?.click?.(
      {} as Electron.MenuItem,
      auxiliaryWindow as unknown as Electron.BaseWindow,
      {} as Electron.KeyboardEvent,
    );
    expect(focusPackageSession).toHaveBeenCalledWith({ mainWindow });
    action?.click?.(
      {} as Electron.MenuItem,
      otherWindow as unknown as Electron.BaseWindow,
      {} as Electron.KeyboardEvent,
    );
    expect(focusPackageSession).toHaveBeenLastCalledWith({
      mainWindow: otherWindow,
    });
  });

  it('groups document creation and opening under File', () => {
    const fileItems = buildFileMenuItems();
    const newItems = getSubmenuItems(
      fileItems.find((item) => item.label === '新規'),
    );
    const openItems = getSubmenuItems(
      fileItems.find((item) => item.label === '開く'),
    );
    const createPackageItem = newItems.find(
      (item) => item.id === 'create-video-package',
    );
    const createItem = newItems.find(
      (item) => item.id === 'create-code-window',
    );
    const openCodeWindowItem = openItems.find(
      (item) => item.id === 'open-code-window-file',
    );

    expect(createPackageItem?.accelerator).toBe('CmdOrCtrl+N');
    expect(createItem?.accelerator).toBe('CmdOrCtrl+Shift+N');
    expect(openCodeWindowItem?.accelerator).toBe('CmdOrCtrl+Option+O');

    if (createPackageItem?.click) {
      Reflect.apply(createPackageItem.click, undefined, []);
    }
    expect(createItem?.click).toBeTypeOf('function');
    if (createItem?.click) {
      Reflect.apply(createItem.click, undefined, []);
    }
    if (openCodeWindowItem?.click) {
      Reflect.apply(openCodeWindowItem.click, undefined, []);
    }

    expect(send).toHaveBeenCalledWith('menu-create-video-package');
    expect(send).toHaveBeenCalledWith('menu-create-code-window-file');
    expect(send).toHaveBeenCalledWith('menu-open-code-window-file');
    expect(otherSend).not.toHaveBeenCalledWith('menu-create-code-window-file');
    expect(otherSend).not.toHaveBeenCalledWith('menu-open-code-window-file');
  });

  it('reopens the detached timeline from Window', () => {
    const timelineItem = buildWindowMenuItems().find(
      (item) => item.label === 'タイムラインを開く',
    );

    expect(timelineItem?.click).toBeTypeOf('function');
    if (timelineItem?.click) {
      Reflect.apply(timelineItem.click, undefined, []);
    }
    expect(openTimelineWindow).toHaveBeenCalledTimes(1);
  });

  it('opens analysis through the owner renderer so the initial snapshot is delivered', () => {
    const item = buildWindowMenuItems().find(
      (entry) => entry.label === '分析を開く',
    );
    if (item?.click) Reflect.apply(item.click, undefined, []);
    expect(send).toHaveBeenCalledWith('menu-show-stats');
    expect(otherSend).not.toHaveBeenCalled();
  });

  it('routes analysis from an auxiliary window to its package, without broadcasting', () => {
    const item = buildWindowMenuItems().find(
      (entry) => entry.label === '分析を開く',
    );
    if (item?.click)
      Reflect.apply(item.click, undefined, [{}, auxiliaryWindow]);
    expect(send).toHaveBeenCalledWith('menu-show-stats');
    expect(otherSend).not.toHaveBeenCalled();
    expect(auxiliaryWindow.webContents.send).not.toHaveBeenCalled();
  });

  it('opens a playlist file from File without broadcasting to other documents', () => {
    const item = getSubmenuItems(
      buildFileMenuItems().find((entry) => entry.label === '開く'),
    ).find((entry) => entry.id === 'open-playlist-file');
    expect(item?.label).toBe('プレイリスト…');
    expect(item?.click).toBeTypeOf('function');
    if (item?.click) Reflect.apply(item.click, undefined, []);
    expect(openPlaylistFile).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
  });

  it('assigns Help a unique accelerator', () => {
    const accelerators = [
      ...buildFileMenuItems(),
      ...buildWindowMenuItems(),
      ...buildHelpMenuItems(false),
    ]
      .flatMap((item) => [item, ...getSubmenuItems(item)])
      .map((item) => item.accelerator)
      .filter(
        (accelerator): accelerator is string => typeof accelerator === 'string',
      );

    expect(accelerators).toContain('CmdOrCtrl+Shift+/');
    expect(new Set(accelerators).size).toBe(accelerators.length);
  });

  it('keeps document lifecycle actions out of Window', () => {
    expect(buildWindowMenuItems().map((item) => item.label)).not.toContain(
      'コードウィンドウを開く',
    );
  });
});

it('delivers the sync menu from a Timeline to its owner only', () => {
  send.mockClear();
  otherSend.mockClear();
  vi.mocked(BrowserWindow.getFocusedWindow).mockReturnValue(auxiliaryWindow as unknown as Electron.BrowserWindow);
  const command = buildSyncMenuItems().find(item => item.id === 'resync-package-audio');
  command?.click?.(
    {} as Electron.MenuItem,
    auxiliaryWindow as unknown as Electron.BrowserWindow,
    {} as Electron.KeyboardEvent,
  );
  vi.mocked(BrowserWindow.getFocusedWindow).mockReturnValue(null);
  expect(send).toHaveBeenCalledExactlyOnceWith('menu-resync-audio');
  expect(otherSend).not.toHaveBeenCalled();
  expect(auxiliaryWindow.webContents.send).not.toHaveBeenCalledWith('menu-resync-audio');
});
