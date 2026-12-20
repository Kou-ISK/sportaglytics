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

// Recorded UID pairs from the two annotated diagrams. Only the test knows
// the archive IDs. The product must never classify on those values.
const directions = [
  [395,186,2],[398,209,2],[399,232,2],
  [400,255,78],[401,278,78],[402,301,78],
  [403,324,53],[404,347,53],[405,370,53],
];
const passes = [
  [313,2,166],[314,56,194],[315,83,222],[318,277,250],
  [306,2,138],[309,56,138],[310,83,138],[316,277,138],
  [311,2,56],[312,56,83],[317,83,277],
];

function verifyEndpoints(layout, matrix) {
  const byRef = new Map(layout.buttons.map(b => [b.nativeOrigin.ref, b.nativeOrigin]));
  const expected = matrix ? passes : directions;
  assert.equal(layout.nativeDraft.links.length, expected.length);
  for (const [i, [ref, from, to]] of expected.entries()) {
    const purple = matrix && i >= 8;
    assert.deepEqual(layout.nativeDraft.links.find(l => l.ref === ref),
      { ref, from, to, kind: purple ? 0 : 1, unresolved: false });
    assert.equal(byRef.get(from)?.role, matrix ? 'code' : 'label');
    assert.equal(byRef.get(to)?.role, purple ? 'code' : 'label');
    assert.equal(byRef.get(from).applyLabelBeforeDeactivations, false);
    assert.equal(byRef.get(to).applyLabelBeforeDeactivations, matrix && i < 4);
  }
}

export async function verifyInertLabelFans({ controls, readTimeline, desktop, until, focus, seek }) {
  const {page, button, layout} = controls;
  verifyEndpoints(layout, false);
  const before = (await readTimeline()).instances;
  await seek(1);
  const start = button('v');
  await start.click();
  await until(() => start.getAttribute('data-code-window-recording').then(v => v === 'true'), 'fan control active');
  await focus(desktop, page, until);
  for (const [,from] of directions) {
    const entry = layout.buttons.find(b => b.nativeOrigin.ref === from);
    const key = entry.nativeOrigin.shortcut.keys;
    assert.match(await button(key).getAttribute('title'), /純正リンク/);
    await button(key).click();
    await page.keyboard.press(key);
  }
  await seek(2);
  await start.click();
  await until(async () => (await readTimeline())?.instances.length === before.length + 1, 'fan control saved');
  const saved = (await readTimeline()).instances;
  const added = saved.filter(c => !before.some(old => old.id === c.id));
  assert.equal(added.length, 1);
  assert.equal(added[0].actionName, 'Open');
  assert.deepEqual(added[0].labels ?? [], []);
  assert.deepEqual(saved.filter(c => c.id !== added[0].id), before);
  await controls.unchanged();
  console.log('PASS nine synthetic diagram edges blocked on click and assigned key');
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
    verifyEndpoints(layout, count === 11);
    const { archiveProfile } = layout.nativeDraft;
    assert.equal(archiveProfile.outerVersion, 100000);
    assert.equal(archiveProfile.innerVersion, 100000);
    const observed = archiveProfile.shapes.filter(s => s.role === 'edge').flatMap(s => s.refs);
    assert.deepEqual(new Set(observed), new Set(layout.nativeDraft.links.map(l => l.ref)));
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
