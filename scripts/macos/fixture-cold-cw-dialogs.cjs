// Compiled into the disposable CI bundle only. Never part of a release.
(() => {
  const flag = process.argv.find((a) => a.startsWith('--user-data-dir='));
  if (!flag) return;
  const path = require('node:path');
  const fs = require('node:fs');
  const profile = flag.slice('--user-data-dir='.length);
  const root = path.dirname(profile);
  if (path.basename(profile) !== 'cold-cw-profile' ||
      !path.basename(root).startsWith('stg-code-window-editable-')) return;
  const { dialog } = require('electron');
  const evidence = path.join(root, 'cold-cw-dialogs.jsonl');
  const log = (entry) => fs.appendFileSync(evidence, JSON.stringify(entry) + '\n');
  dialog.showMessageBox = async (...args) => {
    if (args.at(-1)?.message !== 'Sportscode コードウィンドウを編集用コピーとして開く') {
      throw Error('Unexpected fixture prompt');
    }
    log('consent');
    return { response: 1 };
  };
  dialog.showSaveDialog = async (...args) => {
    if (args.at(-1)?.title !== '編集用コピーを保存') {
      throw Error('Unexpected fixture save dialog');
    }
    log('save');
    return { canceled: false, filePath: path.join(root, 'Cold OS copy.stcw') };
  };
})();
