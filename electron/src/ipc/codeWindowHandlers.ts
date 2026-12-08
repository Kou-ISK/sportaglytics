import { BrowserWindow, dialog, ipcMain } from 'electron';
import * as fs from 'node:fs/promises';
import { extname } from 'node:path';
import { writeTextFileAtomically } from './atomicTextFile';
import { isPlainObject, toOptionalString } from './ipcPayloadGuards';
import { getValidatedEventSenderWindow } from './windowSenderGuards';
import { importSportscodeDraft } from '../sportscodeWindow/importDraft';

interface RegisterCodeWindowHandlersOptions {
  getMainWindow: () => BrowserWindow | null;
}

let isRegistered = false;
let pendingCodeWindowExternalOpen: string | null = null;
let pendingNativeOpen: { filePath: string; ownerId: number } | null = null;

const isNativeCodeWindowPath = (filePath: string): boolean =>
  extname(filePath).toLowerCase() === '.cwcode2sc';

export const setPendingCodeWindowExternalOpen = (
  filePath: string | null,
  owner: BrowserWindow,
): void => {
  pendingCodeWindowExternalOpen = filePath;
  pendingNativeOpen =
    filePath && isNativeCodeWindowPath(filePath)
      ? { filePath, ownerId: owner.id }
      : null;
};

export const getPendingCodeWindowExternalOpen = (): string | null => {
  return pendingCodeWindowExternalOpen;
};

const isCodeWindowPath = (filePath: string): boolean =>
  extname(filePath).toLowerCase() === '.stcw';

const chooseSavePath = async (
  parentWindow: BrowserWindow,
): Promise<string | null> => {
  let defaultPath = 'CodeWindow.stcw';
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await dialog.showSaveDialog(parentWindow, {
      defaultPath,
      filters: [{ name: 'コードウィンドウファイル', extensions: ['stcw'] }],
    });
    if (result.canceled || !result.filePath) return null;
    if (isCodeWindowPath(result.filePath)) return result.filePath;
    // The native overwrite confirmation applied only to the original spelling.
    // Present the corrected filename rather than silently replacing a sibling.
    defaultPath = result.filePath + '.stcw';
  }
  return null;
};

export const registerCodeWindowHandlers = ({
  getMainWindow,
}: RegisterCodeWindowHandlersOptions): void => {
  if (isRegistered) {
    return;
  }
  isRegistered = true;

  ipcMain.handle(
    'code-window:save-file',
    async (event, codeWindow: unknown, filePath?: unknown) => {
      const senderWindow = getValidatedEventSenderWindow(event);
      if (!senderWindow) {
        throw new Error('Invalid code window save sender');
      }
      if (!isPlainObject(codeWindow)) {
        return null;
      }

      try {
        let targetPath = toOptionalString(filePath);
        if (!targetPath) {
          const window = getMainWindow();
          targetPath =
            (await chooseSavePath(
              window && !window.isDestroyed() ? window : senderWindow,
            )) ?? undefined;
        }
        if (!targetPath || !isCodeWindowPath(targetPath)) return null;

        const content = JSON.stringify(codeWindow, null, 2);
        await writeTextFileAtomically(targetPath, content);
        return targetPath;
      } catch (error) {
        console.error('Failed to save code window file:', error);
        return null;
      }
    },
  );

  ipcMain.handle('code-window:load-file', async (event, filePath?: unknown) => {
    const senderWindow = getValidatedEventSenderWindow(event);
    if (!senderWindow) {
      throw new Error('Invalid code window load sender');
    }

    try {
      let targetPath = toOptionalString(filePath);
      if (!targetPath) {
        // The receiver of the new document owns all native dialogs, including
        // when more than one package window is open.
        const result = await dialog.showOpenDialog(senderWindow, {
          properties: ['openFile'],
          filters: [
            {
              name: 'Sportaglytics / Sportscode コードウィンドウ',
              extensions: ['stcw', 'CWcode2SC'],
            },
          ],
        });
        if (
          result.canceled ||
          result.filePaths.length === 0 ||
          senderWindow.isDestroyed()
        )
          return null;
        targetPath = result.filePaths[0];
        if (isNativeCodeWindowPath(targetPath)) {
          return await importSportscodeDraft(senderWindow, targetPath);
        }
      }

      if (isNativeCodeWindowPath(targetPath)) {
        // A raw renderer-supplied path is not a file selection. Only accept
        // the exact one-time document delivered to this window by the OS.
        if (
          pendingNativeOpen?.ownerId !== senderWindow.id ||
          pendingNativeOpen.filePath !== targetPath
        )
          return null;
        pendingNativeOpen = null;
        if (pendingCodeWindowExternalOpen === targetPath)
          pendingCodeWindowExternalOpen = null;
        return await importSportscodeDraft(senderWindow, targetPath);
      }

      if (!isCodeWindowPath(targetPath)) return null;
      const content = await fs.readFile(targetPath, 'utf-8');
      const codeWindow = JSON.parse(content) as unknown;
      return { codeWindow, filePath: targetPath };
    } catch (error) {
      console.error('Failed to load code window file:', error);
      return null;
    }
  });

  ipcMain.handle('code-window:peek-external-open', async (event) => {
    const senderWindow = getValidatedEventSenderWindow(event);
    if (!senderWindow) throw new Error('Invalid code window peek sender');
    if (pendingNativeOpen && pendingNativeOpen.ownerId !== senderWindow.id)
      return null;
    return pendingCodeWindowExternalOpen;
  });

  ipcMain.handle(
    'code-window:consume-external-open',
    async (event, expectedPath?: unknown) => {
      const senderWindow = getValidatedEventSenderWindow(event);
      if (!senderWindow) throw new Error('Invalid code window consume sender');
      if (pendingNativeOpen && pendingNativeOpen.ownerId !== senderWindow.id)
        return null;

      if (!pendingCodeWindowExternalOpen) return null;
      const normalizedExpectedPath = toOptionalString(expectedPath);
      if (
        normalizedExpectedPath &&
        pendingCodeWindowExternalOpen !== normalizedExpectedPath
      ) {
        return null;
      }
      const nextPath = pendingCodeWindowExternalOpen;
      pendingCodeWindowExternalOpen = null;
      return nextPath;
    },
  );
};
