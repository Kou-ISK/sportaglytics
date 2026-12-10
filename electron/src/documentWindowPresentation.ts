import type { BrowserWindow } from 'electron';

type DocumentWindowRole = '再生画面' | 'タイムライン' | 'Find';
const documents = new WeakMap<
  BrowserWindow,
  {
    role: DocumentWindowRole;
    packageName: string | null;
  }
>();

export const getDocumentWindowPackageName = (
  window: BrowserWindow,
): string | null => documents.get(window)?.packageName ?? null;

export const setDocumentWindowPackageName = (
  window: BrowserWindow,
  packageName: string | null,
): void => {
  const document = documents.get(window);
  if (!document || window.isDestroyed()) return;
  document.packageName = packageName?.trim() || null;
  window.setTitle(document.packageName ?? `${document.role} — SporTagLytics`);
};

/** Window names are document-owned, not replaced by the shared HTML title. */
export const registerDocumentWindowTitle = (
  window: BrowserWindow,
  role: DocumentWindowRole,
  packageName: string | null = null,
): void => {
  documents.set(window, { role, packageName: null });
  setDocumentWindowPackageName(window, packageName);
  window.on('page-title-updated', (event) => event.preventDefault());
};

/** Automatic companion windows must not take focus from the opened document. */
export const presentDocumentWindow = (
  window: BrowserWindow,
  activate: boolean,
): void => {
  if (window.isDestroyed()) return;
  if (!activate) {
    if (!window.isMinimized()) window.showInactive();
    return;
  }
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
};
