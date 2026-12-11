import { BrowserWindow, dialog } from 'electron';

type OpenDocument = (path: string, owner: BrowserWindow) => Promise<void>;
let route: OpenDocument | undefined;

export function registerDocumentOpenRoute(open: OpenDocument): void {
  route = open;
}

export async function chooseDocument(
  owner: BrowserWindow | null,
): Promise<void> {
  if (!owner || owner.isDestroyed() || !route) return;
  const selection = await dialog.showOpenDialog(owner, {
    title: 'ファイルを開く',
    properties:
      process.platform === 'darwin'
        ? ['openFile', 'openDirectory']
        : ['openFile'],
    filters: [
      {
        name: 'Sportaglytics・Sportscode 文書',
        extensions: [
          'stcw',
          'CWcode2SC',
          'stpl',
          'stad',
          'stpkg',
          'SCVideo',
          'scpkg',
        ],
      },
    ],
  });
  if (!selection.canceled && selection.filePaths[0] && !owner.isDestroyed())
    await route(selection.filePaths[0], owner);
}
