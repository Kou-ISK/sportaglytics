import {
  reconcileNativeDraft,
  NativeLinkConflict,
} from './reconcileNativeDraft';
import { rememberWorkingRevision } from './workingRevision';
import { isDeepStrictEqual } from 'node:util';
import { app, dialog, type BrowserWindow } from 'electron';
import { workingOrigin, workingPath, rememberOrigin } from './workingOrigin';
import { mkdir, readFile, realpath } from 'node:fs/promises';
import { basename, extname, dirname } from 'node:path';
import { readNativeDraft } from './readInspection';
import { getInspectionWorkerPath } from './workerPath';
import { writeFreshDraft } from './writeFreshDraft';

function inUse(file: string, active?: string | string[]) {
  return Array.isArray(active) ? active.includes(file) : active === file;
}
export async function importSportscodeDraft(
  parent: BrowserWindow,
  sourcePath: string,
  activeWorkingPath?: string | string[],
) {
  try {
    const canonical = await realpath(sourcePath);
    const name = basename(canonical, extname(canonical));
    const { result, digest, verifiedFamily } = await readNativeDraft(
      canonical,
      getInspectionWorkerPath(),
      name,
    );
    if (parent.isDestroyed()) return null;
    const home = app.getPath('userData');
    const filePath = workingPath(home, canonical, digest);
    await mkdir(dirname(filePath), { recursive: true, mode: 0o700 });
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
    if (!inUse(filePath, activeWorkingPath))
      rememberWorkingRevision(parent, filePath, contents);
    if (verifiedFamily && matchesOriginal(result.layout, codeWindow)) {
      // Failure to retain the reference must not prevent direct opening.
      // Without it a later standalone STCW open cannot enable inference.
      await rememberOrigin(home, canonical).catch(() => undefined);
      return { codeWindow, filePath, verifiedFamily: true as const };
    }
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

type Layout = Awaited<ReturnType<typeof readNativeDraft>>['result']['layout'];
function matchesOriginal(original: Layout, doc: unknown) {
  if (
    !doc ||
    typeof doc !== 'object' ||
    !('layout' in doc) ||
    !('version' in doc) ||
    doc.version !== 4
  )
    return false;
  const strip = (layout: Layout) =>
    JSON.parse(
      JSON.stringify({
        ...layout,
        name: null,
        buttons: layout.buttons.map((b) => ({ ...b, name: null })),
      }),
    );
  return isDeepStrictEqual(strip(original), strip(doc.layout as Layout));
}

// Only called on opening an app-managed working document. Compare the exact
// saved graph and recording inputs. A detached file never carries approval.
export async function recheckWorkingDraft(
  parent: BrowserWindow,
  file: string,
  contents: string,
  active?: string | string[],
) {
  try {
    const origin = await workingOrigin(app.getPath('userData'), file);
    if (!origin) return false;
    const { source, digest } = origin;
    const raw = await readNativeDraft(
      source,
      getInspectionWorkerPath(),
      basename(source, extname(source)),
    );
    if (
      parent.isDestroyed() ||
      !raw.verifiedFamily ||
      raw.digest !== digest ||
      !matchesOriginal(raw.result.layout, JSON.parse(contents))
    )
      return false;
    if (!inUse(file, active)) rememberWorkingRevision(parent, file, contents);
    return true;
  } catch {
    return false;
  }
}
