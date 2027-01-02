import {isCodeWindowReport,usesReportCodeRows} from '../../../src/types/settings/codeWindowReport';
import {validWorkingBehavior} from '../../../src/types/settings/workingBehavior';
import { validWorkingLinks } from '../../../src/types/settings/workingLinks';
import {
  nativeCanvas,
  canvasIdentity,
} from '../../../src/types/settings/workingCanvas';
import { isTransitionEffect } from '../../../src/types/settings/transitionLabels';
import { workingChartPresentation } from '../../../src/types/settings/workingShortcut';
import {
  reconcileNativeDraft,
  NativeLinkConflict,
} from './reconcileNativeDraft';
import { rememberWorkingRevision } from './workingRevision';
import { isDeepStrictEqual } from 'node:util';
import { app, dialog, type BrowserWindow } from 'electron';
import {
  managedLocation,
  workingOrigin,
  workingPath,
  rememberOrigin,
  rememberLayout,
  matchesReceipt,
} from './workingOrigin';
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
    if (result.layout.nativeDraft?.archiveProfile || verifiedFamily) {
      await rememberOrigin(home, canonical).catch(() => undefined);
      await rememberLayout(filePath, normalized(result.layout)).catch(
        () => undefined,
      );
    }
    if (verifiedFamily && matchesOriginal(result.layout, codeWindow)) {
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
// The renderer stores axes and category groups in v8, even on an
// otherwise unchanged v4 import. A version alone is never evidence.
function comparableDocument(doc: unknown): doc is { layout: Layout } {
  if (
    !doc ||
    typeof doc !== 'object' ||
    !('layout' in doc) ||
    !('version' in doc)
  )
    return false;
  const layout = doc.layout as Layout;
  if (
    !Array.isArray(layout?.buttons) ||
    layout.buttons.some((b) => !b || typeof b !== 'object')
  )
    return false;
  if (layout.workingCanvasBaseHeight !== undefined && !nativeCanvas(layout))
    return false;
  const report = 'report' in layout ? layout.report : undefined;
  if (report !== undefined && !isCodeWindowReport(report)) return false;
  if ((doc.version === 14) !== usesReportCodeRows(report)) return false;
  if (doc.version === 14) return !!canvasIdentity(layout);
  if (doc.version===13 || layout.buttons.some(b=>b.workingBehavior!==undefined))
    return doc.version===13 && layout.buttons.some(b=>b.workingBehavior!==undefined) &&
      layout.buttons.every(b=>validWorkingBehavior({...b})) && validWorkingLinks(layout);
  if (layout.workingLinks !== undefined || doc.version===12)
    return doc.version===12 && layout.workingLinks!==undefined && validWorkingLinks(layout);
  const hasKey = layout.buttons.some((b) => b.workingShortcut !== undefined);
  if (hasKey) return doc.version === 11;
  const axes = layout.buttons.filter(
    ({ reportChartView: v }) =>
      v &&
      (v.style === 'heatMap' ||
        v.xAxis !== undefined ||
        v.yAxis !== undefined ||
        v.categoryGroup !== undefined),
  );
  if (layout.workingCanvasBaseHeight !== undefined) {
    if (!axes.every(workingChartPresentation)) return false;
    if (layout.buttonLinks?.some((l) => isTransitionEffect(l.type)))
      return doc.version === 10;
    if (layout.buttons.some((b) => b.notePrompt !== undefined))
      return doc.version === 9;
    if (!axes.length && layout.buttonLinks?.some((l) => l.type === 'start'))
      return doc.version === 7;
  }
  return axes.length
    ? doc.version === 8 && axes.every(workingChartPresentation)
    : report === undefined ? doc.version === 4 : doc.version === 5;
}

function matchesOriginal(original: Layout, doc: unknown) {
  return (
    comparableDocument(doc) &&
    isDeepStrictEqual(strip(original), strip(doc.layout))
  );
}

function strip(full: Layout) {
  return JSON.parse(JSON.stringify(canvasIdentity(full) ?? full));
}

function normalized(layout: Layout) {
  // Serialization can reorder fields on an otherwise identical save.
  // Preserve array order (notably the edge list) and every recording input.
  return JSON.stringify(strip(layout), (_key, value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return value;
    return Object.fromEntries(
      Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    );
  });
}

// A false verifiedFamily means ordinary STCW or an inert draft. Refuse the entire
// open, including unlinked recording. Never infer from a receipt alone.
export async function loadWorkingDraft(
  parent: BrowserWindow,
  file: string,
  contents: string,
  active?: string | string[],
) {
  const home = app.getPath('userData');
  let managed = false;
  try {
    managed = await managedLocation(home, file);
    const saved: unknown = JSON.parse(contents);
    if (!managed) return { codeWindow: saved, verifiedFamily: false };
    let codeWindow = saved;
    const origin = await workingOrigin(home, file).catch(() => undefined);
    const raw =
      origin &&
      (await readNativeDraft(
        origin.source,
        getInspectionWorkerPath(),
        basename(origin.source, extname(origin.source)),
      ).catch(() => undefined));
    if (parent.isDestroyed()) return null;
    let verified = false;
    if (raw && raw.digest === origin?.digest) {
      // Validate the immutable edge list even when inference is disabled.
      codeWindow = reconcileNativeDraft(raw.result.layout, saved);
      verified =
        !!raw.verifiedFamily && matchesOriginal(raw.result.layout, codeWindow);
      if (raw.result.layout.nativeDraft?.archiveProfile)
        await rememberLayout(file, normalized(raw.result.layout)).catch(
          () => undefined,
        );
    } else if (
      !comparableDocument(saved) ||
      !(await matchesReceipt(home, file, normalized(saved.layout)))
    ) {
      throw new NativeLinkConflict();
    }
    if (parent.isDestroyed()) return null;
    if (!inUse(file, active)) rememberWorkingRevision(parent, file, contents);
    return { codeWindow, verifiedFamily: verified };
  } catch (error) {
    if (!managed) throw error;
    if (!parent.isDestroyed())
      await dialog.showMessageBox(parent, {
        type: 'warning',
        message: '作業文書の記録設定を確認できませんでした。',
        detail:
          '原本と作業文書のリンク情報が一致しないか、照合に必要な情報がありません。誤記録を防ぐため開きませんでした。原本と作業文書を保持しています。原本が参照できる状態で、原本から開き直してください。',
      });
    return null;
  }
}
