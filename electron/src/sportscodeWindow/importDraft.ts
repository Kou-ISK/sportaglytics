import { dialog, type BrowserWindow } from 'electron';
import { basename, extname } from 'node:path';
import { readNativeDraft } from './readInspection';
import { getInspectionWorkerPath } from './workerPath';
import { writeFreshDraft } from './writeFreshDraft';

export async function importSportscodeDraft(
  parent: BrowserWindow,
  sourcePath: string,
) {
  try {
    const name = basename(sourcePath, extname(sourcePath));
    const codeWindow = await readNativeDraft(
      sourcePath,
      getInspectionWorkerPath(),
      name,
    );
    if (parent.isDestroyed()) return null;
    const { response } = await dialog.showMessageBox(parent, {
      type: 'warning',
      message: 'Sportscode コードウィンドウを編集用コピーとして開く',
      detail:
        '元のファイルは変更しません。ボタンの名前・配置・ID・スクリプトを新しい .stcw に移します。コードモード・ラベルモードで、対応するボタンに保存されたキーを使用できます。競合・未対応の割当はコードウィンドウに表示します。対応する背景色・ボタン背景画像・枠線・文字設定を引き継ぎます。未対応の装飾と記録設定は反映しません。',
      buttons: ['キャンセル', 'コピーを作成…'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (response !== 1 || parent.isDestroyed()) return null;
    const target = await dialog.showSaveDialog(parent, {
      title: '編集用コピーを保存',
      defaultPath: (name || 'コードウィンドウ') + '（編集用コピー）.stcw',
      filters: [{ name: 'コードウィンドウファイル', extensions: ['stcw'] }],
    });
    if (target.canceled || !target.filePath || parent.isDestroyed())
      return null;
    if (extname(target.filePath).toLowerCase() !== '.stcw') {
      throw new Error('invalid draft extension');
    }
    const content = JSON.stringify(codeWindow, null, 2);
    await writeFreshDraft(target.filePath, content);
    // Use the same JSON representation as File > Open for the initial editor
    // load (structured clone otherwise preserves absent optional values).
    return {
      codeWindow: JSON.parse(content) as typeof codeWindow,
      filePath: target.filePath,
    };
  } catch (error) {
    // Do not log user-selected paths, native names or contained scripts.
    if (!parent.isDestroyed()) {
      const exists =
        error instanceof Error && 'code' in error && error.code === 'EEXIST';
      await dialog.showMessageBox(parent, {
        type: 'warning',
        message: '編集用コピーを作成できませんでした。',
        detail: exists
          ? 'その名前のファイルはすでにあります。別の名前を選んでください。既存ファイルは変更していません。'
          : '未対応の形式、または読み込み・保存できない場所です。原本は変更していません。',
      });
    }
    return null;
  }
}
