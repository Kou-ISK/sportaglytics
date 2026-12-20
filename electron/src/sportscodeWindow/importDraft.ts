import {
  reconcileNativeDraft,
  NativeLinkConflict,
} from './reconcileNativeDraft';
import { rememberWorkingRevision } from './workingRevision';
import { app, dialog, type BrowserWindow } from 'electron';
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { readNativeDraft } from './readInspection';
import { getInspectionWorkerPath } from './workerPath';
import { writeFreshDraft } from './writeFreshDraft';

export async function importSportscodeDraft(
  parent: BrowserWindow,
  sourcePath: string,
  activeWorkingPath?: string,
) {
  try {
    const canonical = await realpath(sourcePath);
    const name = basename(canonical, extname(canonical));
    const { result, digest } = await readNativeDraft(
      canonical,
      getInspectionWorkerPath(),
      name,
    );
    if (parent.isDestroyed()) return null;
    const directory = join(
      app.getPath('userData'),
      'native-code-windows',
      createHash('sha256').update(canonical).digest('hex'),
      digest,
    );
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const filePath = join(directory, 'CodeWindow.stcw');
    try {
      await writeFreshDraft(filePath, JSON.stringify(result, null, 2));
    } catch (error) {
      if (
        !(error instanceof Error && 'code' in error && error.code === 'EEXIST')
      )
        throw error;
    }
    // Always read the published document, including edits made since the first open.
    const contents = await readFile(filePath, 'utf8');
    const codeWindow = reconcileNativeDraft(
      result.layout,
      JSON.parse(contents),
    );
    if (parent.isDestroyed()) return null;
    if (filePath !== activeWorkingPath)
      rememberWorkingRevision(parent, filePath, contents);
    return { codeWindow, filePath };
  } catch (error) {
    if (!parent.isDestroyed())
      await dialog.showMessageBox(parent, {
        type: 'warning',
        message: 'コードウィンドウを開けませんでした。',
        detail:
          error instanceof NativeLinkConflict
            ? '原本と作業文書のリンク情報が一致しません。誤記録を防ぐため開きませんでした。どちらも変更していません。'
            : '原本または保存済みの作業文書を読み込めません。原本と以前の作業は保持されています。',
      });
    return null;
  }
}
