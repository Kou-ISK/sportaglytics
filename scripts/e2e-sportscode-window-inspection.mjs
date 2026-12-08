import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';

const command = 'inspect-sportscode-window';
const root = await mkdtemp(join(tmpdir(), 'stg-native-code-window-'));
const dataDir = join(root, 'synthetic-inputs');
let desktop;
const digest = async (file) =>
  createHash('sha256')
    .update(await readFile(file))
    .digest('hex');
async function until(check, description) {
  const deadline = Date.now() + 15_000;
  do {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 60));
  } while (Date.now() < deadline);
  throw new Error('Timed out: ' + description);
}
try {
  const fixtures = JSON.parse(
    await readFile(
      new URL(
        '../electron/src/testing/sportscode-window-fixtures.json',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  await mkdir(dataDir);
  const good = join(dataDir, 'Synthetic duplicate.CWcode2SC');
  const bad = join(dataDir, 'Synthetic unsupported.CWcode2SC');
  const unique = join(dataDir, 'Synthetic unique.CWcode2SC');
  await writeFile(good, Buffer.from(fixtures.ambiguous, 'base64'));
  await writeFile(bad, Buffer.from(fixtures.invalid, 'base64'));
  await writeFile(unique, Buffer.from(fixtures.raw, 'base64'));
  const originals = [good, bad, unique];
  const original = await Promise.all(originals.map(digest));
  desktop = await electron.launch(
    getElectronLaunchOptions(join(root, 'clean-profile')),
  );
  await desktop.firstWindow({ timeout: 15000 });
  await until(
    () =>
      desktop.evaluate(
        ({ Menu }, id) =>
          Boolean(Menu.getApplicationMenu()?.getMenuItemById(id)),
        command,
      ),
    'native menu installed',
  );
  // Only substitute native dialogs that cannot be automated portably. Menu
  // dispatch, file access, decoding worker and the preview are production code.
  await desktop.evaluate(
    ({ dialog }, { good, bad, unique }) => {
      const state = {
        picks: 0,
        warnings: [],
        queue: [null, bad, good, unique],
      };
      globalThis.__syntheticCodeWindowDialogs = state;
      dialog.showOpenDialog = async (...args) => {
        const options = args.at(-1);
        if (options?.filters?.[0]?.extensions?.[0] !== 'CWcode2SC')
          throw new Error('unexpected open dialog');
        const next = state.queue.shift();
        state.picks++;
        return { canceled: !next, filePaths: next ? [next] : [] };
      };
      dialog.showMessageBox = async (...args) => {
        const options = args.at(-1);
        state.warnings.push({
          message: options.message,
          detail: options.detail,
          type: options.type,
        });
        return { response: 0, checkboxChecked: false };
      };
    },
    { good, bad, unique },
  );
  if (process.platform === 'darwin') {
    // macOS keeps the application menu alive even when there are zero windows.
    // Never close windows from any running user instance: all handles belong
    // to this Playwright-launched process and disposable, empty profile.
    await desktop.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows()) {
        if (!w.isDestroyed()) w.destroy();
      }
    });
    await until(
      () =>
        desktop.evaluate(
          ({ BrowserWindow }) => BrowserWindow.getAllWindows().length === 0,
        ),
      'zero document/auxiliary windows on macOS',
    );
  }
  const initialWindowCount = await desktop.evaluate(
    ({ BrowserWindow }) => BrowserWindow.getAllWindows().length,
  );
  const click = () =>
    desktop.evaluate(({ Menu }, id) => {
      const item = Menu.getApplicationMenu()?.getMenuItemById(id);
      if (!item?.enabled)
        throw new Error('inspection menu command is unavailable');
      item.click(undefined, undefined);
    }, command);
  const dialogs = () =>
    desktop.evaluate(() => ({
      picks: globalThis.__syntheticCodeWindowDialogs.picks,
      warnings: globalThis.__syntheticCodeWindowDialogs.warnings,
    }));
  await click();
  await until(async () => (await dialogs()).picks === 1, 'cancelled chooser');
  assert.equal(
    await desktop.evaluate(
      ({ BrowserWindow }) => BrowserWindow.getAllWindows().length,
    ),
    initialWindowCount,
  );
  await click();
  await until(
    async () => (await dialogs()).warnings.length === 1,
    'invalid-file notification',
  );
  const warning = (await dialogs()).warnings[0];
  assert.equal(warning.type, 'warning');
  assert.equal(warning.message, 'コードウィンドウを検査できませんでした。');
  assert.ok(warning.detail.length > 0);
  assert.equal(
    await desktop.evaluate(
      ({ BrowserWindow }) => BrowserWindow.getAllWindows().length,
    ),
    initialWindowCount,
  );
  // Observe both outcomes. A native warning used to surface only as a
  // generic Playwright timeout, hiding the installed-app failure reason.
  const observed = new Set(desktop.windows());
  await click();
  let preview;
  try {
    await until(async () => {
      const { warnings } = await dialogs();
      assert.equal(
        warnings.length,
        1,
        'Known-good inspection returned a warning: ' +
          (warnings.at(-1)?.detail ?? '<none>'),
      );
      preview = desktop.windows().find((page) =>
        !observed.has(page) && page.url().startsWith('data:text/html;base64,'),
      );
      return Boolean(preview);
    }, 'known-good inspection opened its read-only report');
  } catch (error) {
    const state = await dialogs();
    const nativeWindows = await desktop.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((win) => ({
        visible: win.isVisible(),
        report: win.webContents.getURL().startsWith('data:text/html;base64,'),
      })),
    );
    throw new Error(
      'Inspection did not show the expected report: ' +
        JSON.stringify({
          picks: state.picks,
          warningCount: state.warnings.length,
          nativeWindows,
          playwrightWindows: desktop.windows().length,
        }),
      { cause: error },
    );
  }
  await preview
    .getByRole('heading', { name: basename(good), exact: true })
    .waitFor({ timeout: 15000 });
  assert.ok(preview.url().startsWith('data:text/html;base64,'));
  assert.match(await preview.locator('body').innerText(), /読み取り専用/);
  assert.match(
    await preview.locator('body').innerText(),
    /複数一致（特定せず）/,
  );
  assert.match(
    await preview.locator('body').innerText(),
    /1行目: 参照先IDが重複しています/,
  );
  assert.deepEqual(await preview.locator('h2').allTextContents(), [
    'ボタン 2件',
    '名前の参照候補 1件',
    '文字列スクリプトのプレビュー 1件',
    'リンク 1件',
  ]);
  assert.equal(await preview.getByRole('button').count(), 0);
  assert.equal(
    await desktop.evaluate(
      ({ BrowserWindow }) => BrowserWindow.getAllWindows().length,
    ),
    initialWindowCount + 1,
  );
  await click();
  await preview
    .getByRole('heading', { name: basename(unique), exact: true })
    .waitFor({ timeout: 15000 });
  const textOutput = preview.getByRole('row').filter({ hasText: '候補のみ' });
  assert.equal(
    await textOutput.getByRole('cell').nth(2).innerText(),
    'Same name',
  );
  assert.deepEqual(await Promise.all(originals.map(digest)), original);
  assert.deepEqual(
    (await readdir(dataDir)).sort(),
    originals.map((path) => basename(path)).sort(),
  );
  console.log(
    'Native read-only inspection passed: cancel, unsupported, unique and ambiguous IDs, unchanged source' +
      (process.platform === 'darwin' ? ', no existing windows.' : '.'),
  );
} finally {
  await desktop?.close().catch(() => undefined);
  await rm(root, { recursive: true, force: true });
}
