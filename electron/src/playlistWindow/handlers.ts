import { dialog, ipcMain } from 'electron';
import * as path from 'path';
import type { PlaylistFileLoadResult } from '../../../src/types/playlist/core';
import {
  PLAYLIST_WINDOW_CHANNELS,
  isPlaylist,
  isPlaylistCommand,
  isPlaylistItem,
  isPlaylistSyncData,
} from '../../../src/types/ipc/playlistWindow';
import {
  getValidatedEventSenderWindow,
  isEventFromWindow,
} from '../ipc/windowSenderGuards';
import {
  deliverItemsToPlaylistWindow,
  closePlaylistWindow,
  createPlaylistWindow,
  getOpenWindowCount,
  getWindowInfoBySender,
  isPlaylistWindowOpen,
  isSenderPlaylistWindow,
  markPlaylistRendererReady,
  setPlaylistWindowTitleForSender,
  syncToPlaylistWindow,
} from './windowManager';
import {
  getFfmpegPathRef,
  getMainWindowRef,
  getPlaylistWindows,
} from './state';
import { acquirePlaylistSave } from './playlistSaveLease';
import { captureAcceptedEmbeddedDocument } from './acceptedEmbeddedAssets';
import { capturePlaylistSaveSnapshot } from './playlistSaveSnapshot';
import { loadPlaylistFromPath, savePlaylistToPath } from './storage';
import { selectPlaylistPath } from './fileOpen';
import { getPackageSessionForSender } from '../packageSessionRegistry';
import { registerPlaylistMediaReferenceHandlers } from './mediaReferenceHandlers';
import {
  acceptPlaylistDocumentLoad,
  beginPlaylistDocumentLoad,
  cancelPlaylistDocumentLoad,
  isCurrentPlaylistDocumentLoad,
  resolvePlaylistDocumentLoad,
  playlistDocumentRevision,
} from './documentLoad';

export const registerPlaylistHandlers = (): void => {
  registerPlaylistMediaReferenceHandlers();
  ipcMain.on(PLAYLIST_WINDOW_CHANNELS.ready, (event) => {
    if (
      !getValidatedEventSenderWindow(event) ||
      !isSenderPlaylistWindow(event.sender)
    )
      return;
    const info = getWindowInfoBySender(event.sender);
    const openPath = info?.initialFilePath ?? info?.filePath;
    if (openPath)
      event.sender.send(PLAYLIST_WINDOW_CHANNELS.externalOpen, openPath);
  });

  ipcMain.handle(
    PLAYLIST_WINDOW_CHANNELS.openWindow,
    (event, filePath?: unknown) => {
      if (!getValidatedEventSenderWindow(event)) {
        throw new Error('Invalid playlist open sender');
      }

      createPlaylistWindow(
        typeof filePath === 'string' ? filePath : undefined,
        getValidatedEventSenderWindow(event),
      );
    },
  );

  ipcMain.handle(PLAYLIST_WINDOW_CHANNELS.closeWindow, (event) => {
    if (!getValidatedEventSenderWindow(event)) {
      throw new Error('Invalid playlist close sender');
    }

    closePlaylistWindow(getValidatedEventSenderWindow(event));
  });

  ipcMain.handle(PLAYLIST_WINDOW_CHANNELS.isWindowOpen, (event) => {
    if (!getValidatedEventSenderWindow(event)) {
      throw new Error('Invalid playlist state sender');
    }
    return isPlaylistWindowOpen(getValidatedEventSenderWindow(event));
  });

  ipcMain.handle(PLAYLIST_WINDOW_CHANNELS.getOpenCount, (event) => {
    if (!getValidatedEventSenderWindow(event)) {
      throw new Error('Invalid playlist count sender');
    }
    return getOpenWindowCount(getValidatedEventSenderWindow(event));
  });

  ipcMain.handle(
    PLAYLIST_WINDOW_CHANNELS.deliverItemsToPlaylistWindow,
    (event, items: unknown) => {
      const owner = getValidatedEventSenderWindow(event);
      if (
        !owner ||
        !isEventFromWindow(event, owner) ||
        !Array.isArray(items) ||
        items.length === 0 ||
        !items.every(isPlaylistItem)
      ) {
        return false;
      }

      const session = getPackageSessionForSender(event.sender);
      if (session?.mainWindow !== owner) return false;
      return deliverItemsToPlaylistWindow(items, owner);
    },
  );

  ipcMain.on(PLAYLIST_WINDOW_CHANNELS.syncToWindow, (event, data: unknown) => {
    if (
      !isEventFromWindow(event, getMainWindowRef()) ||
      !isPlaylistSyncData(data)
    ) {
      return;
    }

    const session = getPackageSessionForSender(event.sender);
    if (session) syncToPlaylistWindow(data, session.mainWindow);
    else syncToPlaylistWindow(data);
  });

  ipcMain.on(PLAYLIST_WINDOW_CHANNELS.command, (event, command: unknown) => {
    if (!isSenderPlaylistWindow(event.sender) || !isPlaylistCommand(command)) {
      return;
    }

    if (command.type === 'request-sync') {
      markPlaylistRendererReady(event.sender);
    }

    if (command.type === 'accept-loaded-document') {
      if (!getValidatedEventSenderWindow(event)) return;
      const info = getWindowInfoBySender(event.sender);
      if (info) acceptPlaylistDocumentLoad(info, command.loadId);
      return;
    }

    if (command?.type === 'set-dirty') {
      const playlistWindows = getPlaylistWindows();
      for (const [windowId, info] of playlistWindows) {
        if (info.window.webContents === event.sender) {
          info.isDirty = !!command.isDirty;
          console.log(
            `[Playlist] Window ${windowId} isDirty set to:`,
            command.isDirty,
          );
          break;
        }
      }
    }

    const windowInfo = getWindowInfoBySender(event.sender);
    const mainWindow = windowInfo?.session?.mainWindow ?? getMainWindowRef();

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(PLAYLIST_WINDOW_CHANNELS.command, command);
    }
  });

  ipcMain.on(PLAYLIST_WINDOW_CHANNELS.savedAndClose, (event) => {
    if (!isSenderPlaylistWindow(event.sender)) {
      return;
    }

    const sender = event.sender;
    const playlistWindows = getPlaylistWindows();
    for (const [windowId, info] of playlistWindows) {
      if (info.window.webContents === sender) {
        console.log(`[Playlist] Closing window ${windowId} after save`);
        info.isDirty = false;
        if (!info.window.isDestroyed()) {
          info.window.destroy();
        }
        break;
      }
    }
  });

  ipcMain.handle(
    PLAYLIST_WINDOW_CHANNELS.saveFile,
    async (event, playlist: unknown): Promise<string | null> => {
      let releaseSave: (() => void) | null = null;
      try {
        if (!isSenderPlaylistWindow(event.sender) || !isPlaylist(playlist)) {
          return null;
        }

        const windowInfo = getWindowInfoBySender(event.sender);
        if (!windowInfo) return null;
        console.log('FIND_SAVE_OBSERVATION ipc', Date.now(), playlist.items.length, windowInfo.filePath?.endsWith('Find matches.stpl') ?? false, playlistDocumentRevision(windowInfo));
        releaseSave = acquirePlaylistSave(windowInfo);
        if (!releaseSave) return null;
        const revision = playlistDocumentRevision(windowInfo);
        let targetPath = windowInfo?.filePath;

        if (!targetPath) {
          const { filePath } = await dialog.showSaveDialog({
            title: 'プレイリストを保存',
            defaultPath: `${playlist.name || 'playlist'}.stpl`,
            filters: [{ name: 'SporTagLytics Playlist', extensions: ['stpl'] }],
          });

          if (!filePath) return null;
          targetPath = filePath;
        }

        const ffmpegPath = getFfmpegPathRef();
        if (!ffmpegPath) {
          throw new Error('FFmpeg path not set');
        }

        const snapshot = capturePlaylistSaveSnapshot(
          windowInfo,
          playlist,
          revision,
          windowInfo.filePath ?? targetPath,
          targetPath,
        );
        await savePlaylistToPath(
          targetPath,
          playlist,
          event,
          ffmpegPath,
          async () => snapshot.assertCurrent(),
          snapshot.assertCurrent,
          snapshot.reusableAssets,
          windowInfo.filePath ?? targetPath,
        );

        if (
          !windowInfo.window.isDestroyed() &&
          playlistDocumentRevision(windowInfo) === revision
        ) {
          windowInfo.filePath = targetPath;
        }

        console.log('FIND_SAVE_OBSERVATION committed', Date.now(), playlist.items.length, targetPath.endsWith('Find matches.stpl'));
        return targetPath;
      } catch (error) {
        console.error('[Playlist] Save error:', error);
        await dialog.showMessageBox({
          type: 'error',
          title: '保存エラー',
          message: 'プレイリストの保存に失敗しました',
          detail: error instanceof Error ? error.message : String(error),
          buttons: ['OK'],
        });
        return null;
      } finally {
        releaseSave?.();
      }
    },
  );

  ipcMain.handle(
    PLAYLIST_WINDOW_CHANNELS.saveFileAs,
    async (event, playlist: unknown): Promise<string | null> => {
      let releaseSave: (() => void) | null = null;
      try {
        if (!isSenderPlaylistWindow(event.sender) || !isPlaylist(playlist)) {
          return null;
        }

        const windowInfo = getWindowInfoBySender(event.sender);
        if (!windowInfo) return null;
        releaseSave = acquirePlaylistSave(windowInfo);
        if (!releaseSave) return null;
        const revision = playlistDocumentRevision(windowInfo);
        const currentPath = windowInfo?.filePath;
        const defaultName = currentPath
          ? path.basename(currentPath, '.stpl')
          : playlist.name || 'playlist';

        const { filePath } = await dialog.showSaveDialog({
          title: '名前を付けて保存',
          defaultPath: `${defaultName}.stpl`,
          filters: [{ name: 'SporTagLytics Playlist', extensions: ['stpl'] }],
        });

        if (!filePath) return null;

        const ffmpegPath = getFfmpegPathRef();
        if (!ffmpegPath) {
          throw new Error('FFmpeg path not set');
        }

        const snapshot = capturePlaylistSaveSnapshot(
          windowInfo,
          playlist,
          revision,
          windowInfo.filePath ?? filePath,
          filePath,
        );
        await savePlaylistToPath(
          filePath,
          playlist,
          event,
          ffmpegPath,
          async () => snapshot.assertCurrent(),
          snapshot.assertCurrent,
          snapshot.reusableAssets,
          windowInfo.filePath ?? filePath,
        );

        if (
          !windowInfo.window.isDestroyed() &&
          playlistDocumentRevision(windowInfo) === revision
        ) {
          windowInfo.filePath = filePath;
        }

        await dialog.showMessageBox({
          type: 'info',
          title: '保存完了',
          message: 'プレイリストを保存しました',
          detail: `保存先: ${filePath}`,
          buttons: ['OK'],
        });

        return filePath;
      } catch (error) {
        console.error('[Playlist] Save-as error:', error);
        await dialog.showMessageBox({
          type: 'error',
          title: '保存エラー',
          message: 'プレイリストの保存に失敗しました',
          detail: error instanceof Error ? error.message : String(error),
          buttons: ['OK'],
        });

        return null;
      } finally {
        releaseSave?.();
      }
    },
  );

  ipcMain.handle(
    PLAYLIST_WINDOW_CHANNELS.loadFile,
    async (
      event,
      givenPath?: unknown,
    ): Promise<PlaylistFileLoadResult | null> => {
      const senderWindow = getValidatedEventSenderWindow(event);
      if (!senderWindow) return null;
      const windowInfo = isSenderPlaylistWindow(event.sender)
        ? getWindowInfoBySender(event.sender)
        : null;
      const loadId = windowInfo ? beginPlaylistDocumentLoad(windowInfo) : null;
      try {
        let targetPath = typeof givenPath === 'string' ? givenPath : undefined;
        if (!targetPath) {
          targetPath =
            (await selectPlaylistPath(getValidatedEventSenderWindow(event))) ??
            undefined;
        }
        if (!targetPath) {
          if (
            windowInfo &&
            loadId &&
            isCurrentPlaylistDocumentLoad(windowInfo, loadId)
          )
            cancelPlaylistDocumentLoad(windowInfo);
          return null;
        }

        const resolvedPlaylist = await loadPlaylistFromPath(targetPath);
        const snapshot =
          windowInfo && loadId
            ? await captureAcceptedEmbeddedDocument(
                targetPath,
                resolvedPlaylist,
              )
            : null;

        console.log('[Playlist] Loaded from:', targetPath);

        if (windowInfo && loadId) {
          if (
            getWindowInfoBySender(event.sender) !== windowInfo ||
            !resolvePlaylistDocumentLoad(
              windowInfo,
              loadId,
              targetPath,
              snapshot,
            )
          )
            return null;
        } else if (!senderWindow.isDestroyed()) {
          createPlaylistWindow(targetPath, senderWindow);
        } else {
          return null;
        }

        return { playlist: resolvedPlaylist, filePath: targetPath, loadId };
      } catch (error) {
        if (windowInfo && loadId) {
          if (!isCurrentPlaylistDocumentLoad(windowInfo, loadId)) return null;
          cancelPlaylistDocumentLoad(windowInfo);
        }
        console.error('[Playlist] Load error:', error);
        await dialog.showErrorBox(
          '読み込みエラー',
          `プレイリストの読み込みに失敗しました: ${error instanceof Error ? error.message : String(error)}`,
        );
        return null;
      }
    },
  );

  ipcMain.on(
    PLAYLIST_WINDOW_CHANNELS.setWindowTitle,
    (event, title: unknown) => {
      if (!isSenderPlaylistWindow(event.sender) || typeof title !== 'string') {
        return;
      }

      setPlaylistWindowTitleForSender(event.sender, title);
    },
  );
};
