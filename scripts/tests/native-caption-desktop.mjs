import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { expect } from 'playwright/test';

export async function captionDesktop({
  view,
  stop,
  saved,
  openWindow,
  source,
  raw,
  readTimeline,
  initial,
}) {
  const file = await fs.readFile(saved, 'utf8');
  const { buttons } = JSON.parse(file).layout;
  for (const cold of [false, true]) {
    const { code } = cold ? await openWindow(saved) : view;
    for (const mode of ['コード', 'ラベル']) {
      await code.getByRole('button', { name: mode, exact: true }).click();
      for (const [key, output] of [
        ['filteredValue', '14'],
        ['occurrences', '2件'],
        ['recentTime', '0.75 秒'],
        ['recentCount', '1件'],
        ['wonIndex', '2'],
        ['interval', '0.75 秒'],
        ['caption', '2 場面'],
        ['digits', '52'],
        ['converted', '3'],
      ]) {
        const { id } = buttons.find((b) => b.scriptIdentifier === key);
        const surface = code.locator('[data-code-window-button="' + id + '"]');
        await expect(surface.locator('output')).toHaveText(output);
        await surface.click({ timeout: 5000 });
        await expect(surface.locator('output')).toHaveText(output);
      }
    }
    await stop();
    assert.deepEqual((await readTimeline()).instances, initial.instances);
    assert.deepEqual(await fs.readFile(source), raw);
  }
  console.log(
    'PASS passive STRING and NUMBER: native and cold STCW, Code/Label IPC and clicks',
  );
}
