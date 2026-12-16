import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { workingDocument } from './e2e-native-working-path.mjs';

export async function showStoredEdges(page, count) {
  const summary = page.locator('summary').filter({ hasText: '実行できない純正リンク' });
  await summary.click();
  const rows = page.locator('[data-native-edge]');
  await rows.first().waitFor();
  assert.equal(await rows.count(), count);
  return { rows, close: () => summary.click() };
}

// Optional, externally supplied public samples. No network or bundled archives.
export async function checkPublicWindows(desktop, openFile) {
  const option = process.argv.find((arg) => arg.startsWith('--hudl-samples-dir='));
  if (!option) return;
  const dir = option.slice('--hudl-samples-dir='.length);
  assert.ok(dir);
  const samples = [
    ['basicplaytype', '0758d9185d341b60722bc6f34a991eb9665f28a3e342388b1b0dcced3e89cb67', 15, 9, 0],
    ['Passing_Matrix', '91d96f90f2a2906f1fd41c47e8760c7202e05070000d05b0fa811fa5a32f8178', 10, 11, 4],
  ];
  for (const [name, hash, buttons, count, expectedBefore] of samples) {
    const source = join(dir, name + '.CWcode2SC');
    const original = await readFile(source);
    assert.equal(createHash('sha256').update(original).digest('hex'), hash);
    const working = await workingDocument(desktop, source);
    const page = await openFile(source, working);
    const { layout } = JSON.parse(await readFile(working, 'utf8'));
    assert.equal(layout.buttons.length, buttons);
    assert.equal(layout.nativeDraft.links.length, count);
    const { rows, close } = await showStoredEdges(page, count);
    let before = 0;
    for (const [index, edge] of layout.nativeDraft.links.entries()) {
      const row = rows.nth(index);
      assert.equal(await row.getAttribute('data-native-edge'), String(edge.ref));
      const text = await row.innerText();
      assert.ok(text.includes('種別の保存値 ' + edge.kind + '（動作未確認）'));
      const from = text.indexOf('ID native-ref-' + edge.from + '、');
      const to = text.indexOf('ID native-ref-' + edge.to + '、');
      assert.ok(from >= 0 && to > from);
      assert.ok(text.slice(from, to).includes('停止前にラベルを適用 オフ'));
      if (text.slice(to).includes('停止前にラベルを適用 オン')) before++;
      else assert.ok(text.slice(to).includes('停止前にラベルを適用 オフ'));
    }
    assert.equal(before, expectedBefore);
    await close();
    assert.deepEqual(await readFile(source), original);
    console.log('Pinned public Code Window opened with stored edges:', name, count);
  }
}
