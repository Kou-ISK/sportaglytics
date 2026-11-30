import { app, BrowserWindow, dialog } from 'electron';
import { basename, join } from 'node:path';
import { readInspection } from './readInspection';
import { inspectionReport } from './inspectionReport';
let busy = false;
let preview: BrowserWindow | null = null;
export async function openSportscodeInspection(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Sportscode コードウィンドウを検査',
      properties: ['openFile'],
      filters: [
        { name: 'Sportscode コードウィンドウ', extensions: ['CWcode2SC'] },
      ],
    });
    if (canceled || !filePaths[0]) return;
    const base = app.getAppPath();
    const worker = base.endsWith('.asar')
      ? join(
          base + '.unpacked',
          'build/electron/src/sportscodeWindow/inspectionWorker.js',
        )
      : join(__dirname, 'inspectionWorker.js');
    const result = await readInspection(filePaths[0], worker);
    const html = inspectionReport(basename(filePaths[0]), result);
    if (!preview || preview.isDestroyed()) {
      preview = new BrowserWindow({
        width: 860,
        height: 720,
        show: false,
        title: 'コードウィンドウの検査',
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          webSecurity: true,
          javascript: false,
          webviewTag: false,
        },
      });
      preview.removeMenu();
      preview.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      preview.webContents.on('will-navigate', (event) =>
        event.preventDefault(),
      );
      preview.on('closed', () => {
        preview = null;
      });
    }
    const current = preview;
    await current.loadURL(
      'data:text/html;base64,' + Buffer.from(html).toString('base64'),
    );
    if (!current.isDestroyed()) {
      current.show();
      current.focus();
    }
  } catch (error) {
    // Native filesystem error details may contain private paths. Only show our own
    // localizable structural errors; never leak archive content into logs.
    await dialog.showMessageBox({
      type: 'warning',
      message: 'コードウィンドウを検査できませんでした。',
      detail:
        error instanceof Error &&
        !('code' in error) &&
        /^[\u3000-\u9fffA-Za-z0-9 。・（）]+$/.test(error.message)
          ? error.message
          : '未対応の形式か、ファイルにアクセスできません。',
    });
  } finally {
    busy = false;
  }
}
