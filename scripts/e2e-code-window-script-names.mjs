import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';

const root = await fs.mkdtemp(join(tmpdir(), 'stg-script-names-'));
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
      button('game-action', 'Fallback', 75),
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
  await code.getByText('Fallback', { exact: true }).waitFor({ timeout: 15000 });
  await code.getByText('⚠ Missing', { exact: true }).waitFor();
  const expectBrokenReference = async (window) => {
    await window
      .locator(
        '[data-code-window-button="unknown"][title*="1行目"][title*="ID:「missing-id」"]',
      )
      .waitFor();
  };
  await expectBrokenReference(code);
  const output = () => code.getByLabel('SHOW 出力');
  assert.equal(await output().count(), 0);
  await code.getByRole('button', { name: '編集', exact: true }).click();
  await code.locator('[data-code-window-button="anchor"]').dblclick();
  const name = code.getByRole('textbox', {
    name: 'ボタン名（自由入力）',
    exact: true,
  });
  await name.fill('After');
  await code.getByRole('tab', { name: /スクリプト/ }).click();
  assert.equal(
    await code
      .getByRole('textbox', { name: 'ボタンID', exact: true })
      .inputValue(),
    'team-a',
  );
  const showOption = code.getByRole('checkbox', {
    name: 'コード画面に SHOW の出力を表示',
  });
  assert.equal(await showOption.isChecked(), false);
  await showOption.check();
  await code.keyboard.press('Escape');
  const anchor = code.locator('[data-code-window-button="anchor"]');
  const action = code.locator('[data-code-window-button="game-action"]');
  await action.dblclick();
  await code.getByRole('tab', { name: /スクリプト/ }).click();
  const script = code.getByRole('textbox', { name: 'スクリプト', exact: true });
  await script.fill('RENAME #"absent"');
  await code.getByRole('alert').filter({ hasText: 'ID:「absent」' }).waitFor();
  // The textarea uses LF for newly entered text. Existing imported CRLF
  // remains covered separately by the source-preservation test.
  await script.fill(nameScript.replaceAll('\r\n', '\n'));
  await code
    .getByRole('status', { name: 'スクリプトのプレビュー' })
    .getByText('ボタン名：After Scrum', { exact: true })
    .waitFor();
  await code.keyboard.press('Escape');
  const point = { x: 8, y: 8 };
  await anchor.click({ position: point });
  await code.keyboard.press('ControlOrMeta+c');
  await code.keyboard.press('ControlOrMeta+v');
  await anchor.click({ position: point });
  await action.click({ position: point, modifiers: ['Shift'] });
  await code.keyboard.press('ControlOrMeta+c');
  await code.keyboard.press('ControlOrMeta+v');
  await code.getByRole('button', { name: '別名保存' }).click();

  const deadline = Date.now() + 10000;
  let saved;
  do {
    try {
      saved = JSON.parse(await fs.readFile(savedPath, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  } while (!saved && Date.now() < deadline);
  assert.equal(saved?.version, 3);
  assert.equal(saved.layout.buttons[0].name, 'After');
  assert.equal(saved.layout.buttons[0].showScriptOutput, true);
  assert.equal(saved.layout.buttons[0].scriptIdentifier, 'team-a');
  assert.equal(saved.layout.buttons[0].scriptSource, 'SHOW "Team status"');
  assert.equal(saved.layout.buttons[1].name, 'Fallback');
  assert.equal(
    saved.layout.buttons[1].scriptSource,
    nameScript.replaceAll('\r\n', '\n'),
  );
  assert.equal(saved.layout.buttons[2].scriptSource, blockedScript);
  assert.equal(saved.layout.buttons.length, 6);
  assert.deepEqual(
    saved.layout.buttons
      .slice(3)
      .map(({ name, scriptIdentifier, scriptSource }) => [
        name,
        scriptIdentifier,
        scriptSource,
      ]),
    [
      ['After', undefined, 'SHOW "Team status"'],
      ['After', undefined, 'SHOW "Team status"'],
      ['Fallback', undefined, nameScript.replaceAll('\r\n', '\n')],
    ],
  );
  assert.equal(await fs.readFile(sourcePath, 'utf8'), original);
  await code.getByRole('button', { name: 'コード', exact: true }).click();
  assert.equal(await code.getByText('After Scrum', { exact: true }).count(), 2);
  assert.deepEqual(
    await output().allTextContents(),
    Array(3).fill('Team status'),
  );
  assert.equal(await anchor.getByText('After', { exact: true }).count(), 1);
  await code.close();
  const reopened = desktop.waitForEvent('window', { timeout: 15000 });
  await open();
  const nextCode = await reopened;
  await nextCode.getByText('After Scrum', { exact: true }).first().waitFor();
  assert.equal(
    await nextCode.getByText('After Scrum', { exact: true }).count(),
    2,
  );
  await nextCode.getByText('⚠ Missing', { exact: true }).waitFor();
  await expectBrokenReference(nextCode);
  assert.deepEqual(
    await nextCode.getByLabel('SHOW 出力').allTextContents(),
    Array(3).fill('Team status'),
  );
  console.log(
    'Script names: menu open, anchor and script editing, live preview, shortcut paste, local rename, Save As, source untouched, reload passed',
  );
} finally {
  await desktop?.close().catch(() => undefined);
  await fs.rm(root, { recursive: true, force: true });
}
