import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';

const root = await fs.mkdtemp(join(tmpdir(), 'stg-batch-rename-'));
const sourcePath = join(root, 'Before.stcw');
const savedPath = join(root, 'After.stcw');
const nameScript = '$team = BUTTON NAME #"team-a"\r\nRENAME $team + " Scrum"';
const blockedScript = 'RENAME #"missing-id"';
const button = (id, name, y, extra) => ({
  id,
  name,
  x: 20,
  y,
  width: 190,
  height: 36,
  type: 'action',
  ...extra,
});
const raw = {
  version: 3,
  layout: {
    id: 'script-layout',
    name: 'Synthetic names',
    canvasWidth: 480,
    canvasHeight: 380,
    buttons: [
      button('anchor', 'Before', 30, {
        scriptIdentifier: 'team-a',
        scriptSource: 'SHOW "Team status"',
      }),
      button('game-action', 'Fallback', 75, { scriptSource: nameScript }),
      button('unknown', 'Missing', 125, { scriptSource: blockedScript }),
    ],
  },
};
const original = JSON.stringify(raw);
await fs.writeFile(sourcePath, original);
let desktop;
try {
  desktop = await electron.launch(
    getElectronLaunchOptions(join(root, 'profile')),
  );
  const mainPage = await desktop.firstWindow();
  await mainPage.evaluate(() =>
    localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
  );
  await mainPage.reload();
  await mainPage
    .getByText('新しいパッケージを作成', { exact: true })
    .waitFor({ timeout: 15000 });
  await desktop.evaluate(
    ({ dialog }, { sourcePath, savedPath }) => {
      let openCount = 0;
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [openCount++ === 0 ? sourcePath : savedPath],
      });
      dialog.showSaveDialog = async () => ({
        canceled: false,
        filePath: savedPath,
      });
    },
    { sourcePath, savedPath },
  );
  const open = () =>
    desktop.evaluate(async ({ Menu }, id) => {
      const until = Date.now() + 10000;
      let item;
      do {
        item = Menu.getApplicationMenu()?.getMenuItemById(id);
        if (!item) await new Promise((resolve) => setTimeout(resolve, 50));
      } while (!item && Date.now() < until);
      if (!item?.enabled)
        throw new Error('Code Window menu command not available');
      item.click();
    }, 'open-code-window-file');
  const opened = desktop.waitForEvent('window', { timeout: 15000 });
  await open();
  const code = await opened;
  await code
    .getByText('Before Scrum', { exact: true })
    .waitFor({ timeout: 15000 });
  await code.getByText('⚠ Missing', { exact: true }).waitFor();
  const editMode = code.getByRole('button', { name: '編集', exact: true });
  await editMode.click();
  const batch = code.getByRole('button', { name: 'ボタン名を一括変更' });
  const firstButton = code.locator('[data-code-window-button="anchor"]');
  const applyPreset = async () => {
    await batch.click();
    await code.locator('input[type=file]').setInputFiles({
      name: 'batch_rename.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(',Match 1,Match 2\r\nteam-a,North,South'),
    });
    await code.getByText('team-a: Before → North', { exact: true }).waitFor();
    await code.getByRole('combobox', { name: '名前のセット' }).click();
    await code.getByRole('option', { name: 'Match 2' }).click();
    await code.getByText('team-a: Before → South', { exact: true }).waitFor();
    await code.getByRole('button', { name: '名前を変更', exact: true }).click();
    await firstButton.getByText('South', { exact: true }).waitFor();
  };
  await applyPreset();
  // The editor yields to a modal until its exit transition has completed.
  await code.locator('[role="dialog"]').waitFor({ state: 'detached' });
  await editMode.focus();
  await code.keyboard.press('ControlOrMeta+z');
  await firstButton.getByText('Before', { exact: true }).waitFor();
  await applyPreset();
  await code.getByRole('button', { name: '別名保存' }).click();
  const until = Date.now() + 10000;
  while (!(await fs.stat(savedPath).catch(() => null)) && Date.now() < until)
    await new Promise((resolve) => setTimeout(resolve, 50));
  const saved = JSON.parse(await fs.readFile(savedPath, 'utf8'));
  assert.equal(saved.layout.buttons[0].name, 'South');
  assert.equal(saved.layout.buttons[0].scriptIdentifier, 'team-a');
  assert.equal(saved.layout.buttons[0].scriptSource, 'SHOW "Team status"');
  assert.equal(saved.layout.buttons[1].scriptSource, nameScript);
  assert.equal(await fs.readFile(sourcePath, 'utf8'), original);
  await code.getByRole('button', { name: 'コード', exact: true }).click();
  await code.getByText('South Scrum', { exact: true }).waitFor();
  await code.getByText('⚠ Missing', { exact: true }).waitFor();
  await code.close();
  const reopened = desktop.waitForEvent('window', { timeout: 15000 });
  await open();
  const next = await reopened;
  await next
    .getByText('South Scrum', { exact: true })
    .waitFor({ timeout: 15000 });
  console.log(
    'Code Window Batch Rename: preview, one-step undo, new preset, reference update, Save As, source untouched, reopen passed',
  );
} finally {
  await desktop?.close().catch(() => undefined);
  await fs.rm(root, { recursive: true, force: true });
}
