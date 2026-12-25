import { BrowserWindow, dialog, ipcMain } from 'electron';
import * as fs from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { saveCodeWindowRevision } from '../sportscodeWindow/workingRevision';
import { isPlainObject, toOptionalString } from './ipcPayloadGuards';
import { getValidatedEventSenderWindow } from './windowSenderGuards';
import { readNativeDraft } from '../sportscodeWindow/readInspection';
import { getInspectionWorkerPath } from '../sportscodeWindow/workerPath';
import { importSportscodeDraft, recheckWorkingDraft } from '../sportscodeWindow/importDraft';

interface RegisterCodeWindowHandlersOptions {
  getMainWindow: () => BrowserWindow | null;
}

let isRegistered = false;
const pendingDocuments = new WeakMap<BrowserWindow, {path:string; announced:boolean}>();

const isNativeCodeWindowPath = (filePath: string): boolean =>
  extname(filePath).toLowerCase() === '.cwcode2sc';

export const setPendingCodeWindowExternalOpen = (
  filePath: string | null,
  owner: BrowserWindow,
): void => {
  if (filePath) pendingDocuments.set(owner, {path:filePath, announced:true});
  else pendingDocuments.delete(owner);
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

// Save As resolves its destination in the native dialog. Reject collisions
// before writing, including a different spelling of an already open file.
async function sharesOpenDocument(target:string, protectedPaths:unknown):Promise<boolean>{
  if(protectedPaths===undefined) return false;
  if(!Array.isArray(protectedPaths) || protectedPaths.length>4 ||
     !protectedPaths.every(p=>typeof p==='string' && p)) return true;
  const identity=async (path:string)=>{
    try{return await fs.stat(path,{bigint:true});}
    catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT') throw error;}
  };
  const current=await identity(target);
  for(const path of protectedPaths){
    if(resolve(path)===resolve(target)) return true;
    if(!current)continue;
    const item=await identity(path);
    if(item && current.ino===item.ino && current.dev===item.dev) return true;
  }
  return false;
}

export const registerCodeWindowHandlers = ({
  getMainWindow,
}: RegisterCodeWindowHandlersOptions): void => {
  if (isRegistered) {
    return;
  }
  isRegistered = true;

  ipcMain.handle(
    'code-window:save-file',
    async (event, codeWindow: unknown, filePath?: unknown, protectedPaths?:unknown) => {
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

        if (await sharesOpenDocument(targetPath, protectedPaths)) {
          await dialog.showMessageBox(senderWindow, {
            type: 'warning',
            message:
              'この試合の別のコードウィンドウで開いています。別の保存先を選んでください。',
          });
          return null;
        }
        const content = JSON.stringify(codeWindow, null, 2);
        if (!(await saveCodeWindowRevision(senderWindow,targetPath,content))) {
          await dialog.showMessageBox(senderWindow, {type:'warning', message:'他のウィンドウで作業文書が変更されました。', detail:'現在の編集を残すには別名保存してください。最新版は純正文書から開き直せます。'});
          return null;
        }
        return targetPath;
      } catch (error) {
        console.error('Failed to save code window file:', error);
        return null;
      }
    },
  );

  ipcMain.handle('code-window:load-file', async (event, filePath?: unknown, activeWorkingPath?: unknown, purpose?: unknown) => {
    const senderWindow = getValidatedEventSenderWindow(event);
    if (!senderWindow) {
      throw new Error('Invalid code window load sender');
    }

    try {
      // Palette requests must always use this window's file picker. Inspect
      // the source without creating or registering a working revision.
      if (purpose !== undefined && (purpose !== 'palette' || filePath !== undefined ||
          activeWorkingPath !== undefined)) return null;
      if (Array.isArray(activeWorkingPath) && (activeWorkingPath.length>4 ||
          !activeWorkingPath.every(p=>typeof p==='string' && p))) return null;
      const activePaths=Array.isArray(activeWorkingPath) ? activeWorkingPath : toOptionalString(activeWorkingPath);
      let targetPath = toOptionalString(filePath);
      if (!targetPath) {
        // The receiver of the new document owns all native dialogs, including
        // when more than one package window is open.
        const result = await dialog.showOpenDialog(senderWindow, {
          properties: ['openFile'],
          filters: [
            {
              name: 'Sportaglytics / Sportscode コードウィンドウ',
              extensions: purpose === 'palette' ? ['CWcode2SC'] : ['stcw', 'CWcode2SC'],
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
        if (purpose === 'palette') {
          if (!isNativeCodeWindowPath(targetPath)) return null;
          const {result: codeWindow} = await readNativeDraft(
            await fs.realpath(targetPath), getInspectionWorkerPath(), 'Palette',
          );
          return senderWindow.isDestroyed() ? null : { codeWindow, filePath: targetPath };
        }
        if (isNativeCodeWindowPath(targetPath)) {
          const draft = await importSportscodeDraft(
            senderWindow,
            targetPath,
            activePaths,
          );
          return draft && { ...draft, nativeSource: true };
        }
      }

      if (isNativeCodeWindowPath(targetPath)) {
        // A raw renderer-supplied path is not a file selection. Only accept
        // the exact one-time document delivered to this window by the OS.
        if (pendingDocuments.get(senderWindow)?.path !== targetPath) return null;
        pendingDocuments.delete(senderWindow);
        return await importSportscodeDraft(senderWindow, targetPath, activePaths);
      }

      if (!isCodeWindowPath(targetPath)) return null;
      const content = await fs.readFile(targetPath, 'utf-8');
      const codeWindow = JSON.parse(content) as unknown;
      const verified = isPlainObject(codeWindow) && isPlainObject(codeWindow.layout) &&
        isPlainObject(codeWindow.layout.nativeDraft) &&
        await recheckWorkingDraft(senderWindow,targetPath,content,activePaths);
      if(senderWindow.isDestroyed())return null;
      return { codeWindow, filePath: targetPath, ...(verified?{verifiedFamily:true as const}:{}) };
    } catch (error) {
      console.error('Failed to load code window file:', error);
      return null;
    }
  });

  ipcMain.handle('code-window:peek-external-open', async (event) => {
    const senderWindow = getValidatedEventSenderWindow(event);
    if (!senderWindow) throw new Error('Invalid code window peek sender');
    const pending = pendingDocuments.get(senderWindow);
    return pending?.announced ? pending.path : null;
  });

  ipcMain.handle(
    'code-window:consume-external-open',
    async (event, expectedPath?: unknown) => {
      const senderWindow = getValidatedEventSenderWindow(event);
      if (!senderWindow) throw new Error('Invalid code window consume sender');
      const pending = pendingDocuments.get(senderWindow);
      if (!pending?.announced) return null;
      const expected = toOptionalString(expectedPath);
      if (expected && pending.path !== expected) return null;
      if (isNativeCodeWindowPath(pending.path)) pending.announced = false;
      else pendingDocuments.delete(senderWindow);
      return pending.path;
    },
  );
};
