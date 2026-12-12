import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';

export async function workingDocument(app, source) {
  const profile = await app.evaluate(({ app }) => app.getPath('userData'));
  const hash = (input) => createHash('sha256').update(input).digest('hex');
  return join(
    profile,
    'native-code-windows',
    hash(await realpath(source)),
    hash(await readFile(source)),
    'CodeWindow.stcw',
  );
}

export async function reopenActiveDraft(desktop, panel, open) {
  // Re-select the original through the Code Window chooser after dismissing
  // the detached panel. The match still owns the unsaved edit.
  await panel.close();
  await desktop.evaluate(() => {
    globalThis.__nativeDraftDialogs.reselectOriginal = true;
  });
  const restored = desktop.waitForEvent('window', { timeout: 15000 });
  await open();
  const active = await restored;
  await active
    .getByRole('combobox', { name: '取り込んだボタンを選ぶ' })
    .click();
  await active
    .getByRole('option', { name: '1. Persistent native edit', exact: true })
    .click({ timeout: 5000 });
  await active.keyboard.press('Escape');
  return active;
}
