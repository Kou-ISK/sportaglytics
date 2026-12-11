import { chooseDocument } from './openDocument';
import { app, BrowserWindow } from 'electron';
import { openSportscodeInspection } from '../sportscodeWindow/openInspection';
import { openLiveCaptureWindow } from '../liveCapture/captureWindow';
import { EVENT_DETECTION_CHANNELS } from '../../../src/types/ipc/eventDetection';
import {
  focusPackageSession,
  getPackageSessionForWindow,
} from '../packageSessionRegistry';
import { createPlaylistWindow, openPlaylistFile } from '../playlistWindow';
import { openHelpWindow } from '../helpWindow';
import { openSettingsWindow } from '../settingsWindow';
import { openTimelineFind, openTimelineWindow } from '../timelineWindow';
import { buildRecentPackageItems } from './recentPackageMenu';
import { openClipExportFromMenu } from './clipExportMenuAction';
import { openPackageBackupFromMenu } from './packageBackupMenuAction';
import { openVersionInfoWindow } from './menuWindowActions';
import {
  sendCodeWindowCommand,
  sendMenuCommand,
  sendToAllWindows,
} from './menuCommandDelivery';

const getBrowserWindowOwner = (
  window: Electron.BaseWindow | undefined,
): BrowserWindow | undefined =>
  window
    ? BrowserWindow.getAllWindows().find(
        (candidate) => candidate.id === window.id,
      )
    : undefined;

export const buildAppMenuItems = (
  isMac: boolean,
): Electron.MenuItemConstructorOptions[] => [
  ...(isMac
    ? [{ role: 'about' as const, label: `${app.name}について` }]
    : [{ label: 'バージョン情報', click: openVersionInfoWindow }]),
  { type: 'separator' },
  {
    label: '設定…',
    accelerator: 'CmdOrCtrl+,',
    click: () => {
      openSettingsWindow();
    },
  },
  { type: 'separator' },
  { role: 'services' as const, label: 'サービス' },
  { type: 'separator' },
  { role: 'hide' as const, label: `${app.name}を隠す` },
  { role: 'hideOthers' as const, label: 'ほかを隠す' },
  { role: 'unhide' as const, label: 'すべて表示' },
  { type: 'separator' },
  { role: 'quit' as const, label: `${app.name}を終了` },
];

export const buildFindMenuItems = (): Electron.MenuItemConstructorOptions[] => [
  {
    id: 'open-front-timeline-find',
    label:
      process.platform === 'darwin' ? 'Find を開く　⌘F' : 'Find を開く　Ctrl+F',
    // The focused renderer handles the chord so text fields and IMEs retain it.
    click: (_item, win) => {
      void openTimelineFind(
        getBrowserWindowOwner(win) ?? BrowserWindow.getFocusedWindow(),
      );
    },
  },
];

export const buildFileMenuItems = (): Electron.MenuItemConstructorOptions[] => [
  {
    label: '新規',
    submenu: [
      {
        id: 'create-video-package',
        label: 'パッケージ…',
        accelerator: 'CmdOrCtrl+N',
        click: () => {
          sendToAllWindows('menu-create-video-package');
        },
      },
      {
        id: 'create-code-window',
        label: 'コードウィンドウ…',
        accelerator: 'CmdOrCtrl+Shift+N',
        click: () => {
          sendCodeWindowCommand('menu-create-code-window-file');
        },
      },
      {
        label: 'Report テンプレートから…',
        submenu: [
          { label: 'ラインアウト成功率', click: () => sendCodeWindowCommand('menu-create-code-window-file','lineout') },
          { label: 'スクラム成功率', click: () => sendCodeWindowCommand('menu-create-code-window-file','scrum') },
        ],
      },
    ],
  },
  {
    label: '開く',
    submenu: [
      {
        id: 'open-document',
        label: 'ファイル…',
        accelerator: process.platform === 'darwin' ? 'Cmd+O' : undefined,
        click: (_item, win) => void chooseDocument(getBrowserWindowOwner(win) ?? BrowserWindow.getFocusedWindow()),
      },
      {
        id: 'open-video-package',
        label: 'パッケージ…',
        accelerator: process.platform === 'darwin' ? undefined : 'Ctrl+O',
        click: () => {
          sendToAllWindows('menu-open-package');
        },
      },
      {
        id: 'open-code-window-file',
        label: 'コードウィンドウ…',
        accelerator: 'CmdOrCtrl+Option+O',
        click: () => {
          sendCodeWindowCommand('menu-open-code-window-file');
        },
      },
      {
        id: 'inspect-sportscode-window',
        label: 'Sportscode コードウィンドウを検査…',
        click: () => {
          void openSportscodeInspection();
        },
      },
      {
        id: 'open-playlist-file',
        label: 'プレイリスト…',
        click: (_menuItem, browserWindow) => {
          void openPlaylistFile(getBrowserWindowOwner(browserWindow));
        },
      },
    ],
  },
  {
    label: '最近開いたパッケージ',
    submenu: buildRecentPackageItems(),
  },
  {
    id: 'live-capture',
    label: 'ライブキャプチャ…',
    click: openLiveCaptureWindow,
  },
  {
    id: 'show-package-backup',
    label: '更新前のバックアップ…',
    click: (_item, window) => {
      void openPackageBackupFromMenu(window);
    },
  },
  { type: 'separator' },
  { role: 'close' as const, label: 'ウィンドウを閉じる' },
  { type: 'separator' },
  {
    label: 'インポート',
    submenu: [
      {
        label: 'タイムライン（JSON）',
        click: (_menuItem, browserWindow) => {
          sendMenuCommand(
            getBrowserWindowOwner(browserWindow),
            'menu-import-timeline',
          );
        },
      },
      {
        label: 'SCTimeline（JSON）',
        click: (_menuItem, browserWindow) => {
          sendMenuCommand(
            getBrowserWindowOwner(browserWindow),
            'menu-import-timeline',
          );
        },
      },
    ],
  },
  {
    label: 'エクスポート',
    submenu: [
      {
        id: 'export-video-clips',
        label: '映像クリップ（オーバーレイ付き）',
        click: (_menuItem, browserWindow) => {
          void openClipExportFromMenu(browserWindow);
        },
      },
      ...buildTimelineExportItems(),
    ],
  },
];

function buildTimelineExportItems(): Electron.MenuItemConstructorOptions[] {
  return [
    {
      label: 'タイムライン（JSON）',
      click: (_menuItem, browserWindow) => {
        sendMenuCommand(
          getBrowserWindowOwner(browserWindow),
          'menu-export-timeline',
          'json',
        );
      },
    },
    {
      label: 'タイムライン（YouTube用CSV）',
      click: (_menuItem, browserWindow) => {
        sendMenuCommand(
          getBrowserWindowOwner(browserWindow),
          'menu-export-timeline',
          'csv',
        );
      },
    },
    {
      label: 'タイムライン（分析用CSV）',
      click: (_menuItem, browserWindow) => {
        sendMenuCommand(
          getBrowserWindowOwner(browserWindow),
          'menu-export-analysis-raw-csv',
        );
      },
    },
    {
      label: 'SCTimeline（JSON）',
      click: (_menuItem, browserWindow) => {
        sendMenuCommand(
          getBrowserWindowOwner(browserWindow),
          'menu-export-timeline',
          'sctimeline',
        );
      },
    },
  ];
}

export const buildEditMenuItems = (): Electron.MenuItemConstructorOptions[] => [
  { role: 'undo' as const, label: '元に戻す' },
  { role: 'redo' as const, label: 'やり直す' },
  { type: 'separator' },
  { role: 'cut' as const, label: '切り取り' },
  { role: 'copy' as const, label: 'コピー' },
  { role: 'paste' as const, label: '貼り付け' },
  { role: 'pasteAndMatchStyle' as const, label: 'スタイルに合わせて貼り付け' },
  { role: 'delete' as const, label: '削除' },
  { type: 'separator' },
  { role: 'selectAll' as const, label: 'すべて選択' },
];

const sendSyncCommand = (
  window: Electron.BaseWindow | undefined,
  channel: string,
  ...args: unknown[]
): void => {
  const owner = window
    ? getBrowserWindowOwner(window)
    : BrowserWindow.getFocusedWindow();
  sendMenuCommand(
    getPackageSessionForWindow(owner)?.mainWindow,
    channel,
    ...args,
  );
};

export const buildSyncMenuItems = (): Electron.MenuItemConstructorOptions[] => [
  {
    id: 'resync-package-audio',
    label: '自動同期（音声解析）',
    accelerator: 'CmdOrCtrl+Shift+S',
    click: (_item, window) => sendSyncCommand(window, 'menu-resync-audio'),
  },
  {
    label: '手動同期モード',
    accelerator: 'CmdOrCtrl+Shift+T',
    click: (_item, window) =>
      sendSyncCommand(window, 'menu-set-sync-mode', 'manual'),
  },
  { type: 'separator' },
  {
    label: '同期オフセットをリセット',
    accelerator: 'CmdOrCtrl+Shift+R',
    click: (_item, window) => sendSyncCommand(window, 'menu-reset-sync'),
  },
];

export const buildAnalysisMenuItems =
  (): Electron.MenuItemConstructorOptions[] => [
    {
      label: '自動イベント検出…',
      click: (_menuItem, browserWindow) => {
        const owner = getPackageSessionForWindow(
          getBrowserWindowOwner(browserWindow) ??
            BrowserWindow.getFocusedWindow(),
        );
        sendMenuCommand(
          owner?.mainWindow,
          EVENT_DETECTION_CHANNELS.openRequested,
        );
      },
    },
  ];

export const buildWindowMenuItems =
  (): Electron.MenuItemConstructorOptions[] => [
    {
      label: '再生画面を表示',
      click: (_menuItem, browserWindow) => {
        const session = getPackageSessionForWindow(
          getBrowserWindowOwner(browserWindow) ??
            BrowserWindow.getFocusedWindow(),
        );
        if (session) focusPackageSession(session);
      },
    },
    {
      label: 'タイムラインを開く',
      click: (_menuItem, browserWindow) => {
        void openTimelineWindow(getBrowserWindowOwner(browserWindow));
      },
    },
    {
      id: 'open-front-timeline-matrix',
      label: 'Matrix を開く',
      click: (_item, window) => {
        const session = getPackageSessionForWindow(getBrowserWindowOwner(window) ?? BrowserWindow.getFocusedWindow());
        if (session?.packagePath) sendMenuCommand(session.mainWindow, 'menu-show-stats', 'matrix');
      },
    },
    {
      label: '分析を開く',
      click: (_menuItem, browserWindow) => {
        const owner =
          getBrowserWindowOwner(browserWindow) ??
          BrowserWindow.getFocusedWindow() ??
          BrowserWindow.getAllWindows()[0];
        sendMenuCommand(
          owner
            ? (getPackageSessionForWindow(owner)?.mainWindow ?? owner)
            : undefined,
          'menu-show-stats',
        );
      },
    },
    {
      label: 'プレイリストを開く',
      click: (_menuItem, browserWindow) => {
        createPlaylistWindow(undefined, getBrowserWindowOwner(browserWindow));
      },
    },
    { type: 'separator' },
    { role: 'minimize' as const, label: '最小化' },
    { role: 'zoom' as const, label: 'ウィンドウを拡大/縮小' },
    { type: 'separator' },
    { role: 'front' as const, label: 'すべてを前面に表示' },
  ];

export const buildHelpMenuItems = (
  isDevEnv: boolean,
): Electron.MenuItemConstructorOptions[] => {
  const helpMenuItems: Electron.MenuItemConstructorOptions[] = [
    {
      id: 'open-help',
      label: 'SporTagLytics ヘルプ',
      accelerator: 'CmdOrCtrl+Shift+/',
      click: () => openHelpWindow(),
    },
  ];
  if (isDevEnv) {
    helpMenuItems.push(
      { type: 'separator' },
      {
        label: '開発者ツール',
        click: () => {
          const focusedWindow = BrowserWindow.getFocusedWindow();
          if (focusedWindow) {
            focusedWindow.webContents.toggleDevTools();
          }
        },
      },
    );
  }
  return helpMenuItems;
};
