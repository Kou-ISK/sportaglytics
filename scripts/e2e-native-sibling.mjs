import assert from 'node:assert/strict';
import { copyFile, readFile, mkdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { deliverFixtureToRunningApp } from './e2e-external-open-real.mjs';
import { workingDocument } from './e2e-native-working-path.mjs';

export async function deliverNativeWindow(desktop, path, profile, installed) {
  const opened = desktop.waitForEvent('window', {
    timeout: 15000,
    predicate: async (page) => {
      await page.waitForLoadState('domcontentloaded');
      return page.url().includes('coding-panel');
    },
  });
  if (installed) deliverFixtureToRunningApp(path, profile);
  else
    await desktop.evaluate(({ app }, source) => {
      if (process.platform === 'darwin')
        app.emit('open-file', { preventDefault() {} }, source);
      else app.emit('second-instance', {}, [process.execPath, source]);
    }, path);
  return opened;
}

// A and B share basename, content and native object IDs. Only the original
// path should restore A's edits, even when both are opened by the same process.
export async function verifySiblingHandoff(
  desktop,
  root,
  originalPath,
  original,
  installed,
) {
  const profile = join(root, 'profile');
  const folder = join(root, '別の試合');
  await mkdir(folder);
  const sibling = join(folder, basename(originalPath));
  await copyFile(originalPath, sibling);
  const a = await workingDocument(desktop, originalPath);
  const b = await workingDocument(desktop, sibling);
  assert.notEqual(a, b);
  const edited = await readFile(a);
  const pid = desktop.process().pid;
  for (const [path, title] of [
    [sibling, 'Same name'],
    [originalPath, 'Persistent native edit'],
  ]) {
    const page = await deliverNativeWindow(desktop, path, profile, installed);
    await page
      .getByRole('combobox', { name: '取り込んだボタンを選ぶ' })
      .click();
    await page
      .getByRole('option', { name: '1. ' + title, exact: true })
      .click();
    await page.close();
    assert.equal(desktop.process().pid, pid);
    assert.deepEqual(await readFile(a), edited);
    assert.equal(
      JSON.parse(await readFile(b, 'utf8')).layout.buttons[0].name,
      'Same name',
    );
    for (const file of [originalPath, sibling])
      assert.deepEqual(await readFile(file), original);
  }
  console.log(
    'PASS cold A → warm B → warm A: identical native documents retain independent edits and original bytes',
    installed ? 'installed handoff' : 'synthetic OS notification',
  );
}
