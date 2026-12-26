import { expect } from 'playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { workingDocument } from './e2e-native-working-path.mjs';

const control = (page, id) =>
  page.locator('[data-code-window-button="' + id + '"]');
async function checkNames(page, { codeId, labelId }) {
  for (const [id, title] of [
    [codeId, 'South Set'],
    [labelId, 'South Feed'],
  ]) {
    await control(page, id)
      .getByText(title, { exact: true })
      .waitFor({ timeout: 10000 });
  }
}

export async function verifyNativeBatchNames({
  desktop,
  root,
  openFile,
  record,
  readTimeline,
  until,
}) {
  const source = join(root, 'Lineups.CWcode2SC');
  const bytes = Buffer.from(
    await fs.readFile(
      new URL(
        '../electron/src/sportscodeWindow/edit-guards.synthetic.b64',
        import.meta.url,
      ),
      'utf8',
    ),
    'base64',
  );
  await fs.writeFile(source, bytes, { flag: 'wx' });
  const working = await workingDocument(desktop, source);
  const page = await openFile(source, working);
  const original = JSON.parse(await fs.readFile(working, 'utf8'));
  const key = (value) =>
    original.layout.buttons.find(
      (b) => b.nativeOrigin?.shortcut?.keys === value,
    ).id;
  const ids = { codeId: key('c'), labelId: key('C') };
  const before = await readTimeline();
  const edit = page.getByRole('button', { name: '編集', exact: true });
  await edit.click();
  const rename = async () => {
    await page.getByRole('button', { name: 'ボタン名を一括変更' }).click();
    const dialog = page.getByRole('dialog', { name: 'ボタン名を一括変更' });
    await dialog.locator('input[type=file]').setInputFiles({
      name: 'lineups.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        ',Blocked,New match\nvisitor,North,South\nphase,Bad,Outcome\nanchor,Linked,',
      ),
    });
    const confirm = dialog.getByRole('button', {
      name: '名前を変更',
      exact: true,
    });
    await dialog.getByText(/「anchor」/).waitFor();
    assert.ok(await confirm.isDisabled());
    await dialog.getByRole('combobox', { name: '名前のセット' }).click();
    await page.getByRole('option', { name: 'New match' }).click();
    await dialog
      .getByText('visitor: Away input → South', { exact: true })
      .waitFor();
    const changes = dialog.getByRole('region', { name: '記録名の変更' });
    await changes
      .getByText('コード「Away input Lineout」 → コード「South Lineout」', {
        exact: true,
      })
      .waitFor();
    await changes
      .getByText(
        'ラベル「Set Piece / Away input Throw」 → ラベル「Outcome / South Throw」',
        { exact: true },
      )
      .waitFor();
    await changes
      .getByText(
        '自動ラベル「Mark → Side / Away input」 → 自動ラベル「Mark → Side / South」',
        { exact: true },
      )
      .waitFor();
    await confirm.click();
    await dialog.waitFor({ state: 'detached' });
  };
  await rename();
  await edit.focus();
  await page.keyboard.press('ControlOrMeta+z');
  // The second preview asserts the first edit was undone as a single unit.
  await rename();
  const search = async (scope, text) => {
    await page.getByRole('button', { name: 'ボタンを検索・置換' }).click();
    const dialog = page.getByRole('dialog', { name: 'ボタンを検索・置換' });
    await dialog.getByRole('combobox', { name: '検索対象' }).click();
    await page.getByRole('option', { name: scope, exact: true }).click();
    await dialog.getByLabel('検索する文字').fill(text);
    return dialog;
  };
  const links = await search('リンクと状態参照', 'anchor');
  await links
    .getByText(/動作未確認/)
    .first()
    .waitFor();
  await links
    .getByRole('button', { name: '参照を開く', exact: false })
    .first()
    .click();
  const inspector = page.getByRole('dialog', { name: 'ボタン Inspector' });
  await inspector.waitFor();
  await inspector.locator('summary').filter({ hasText: 'リンク設定' }).click();
  await expect(inspector.getByText(/原本の保存順/).first()).toBeVisible();
  await expect(inspector.getByLabel('リンク先コード')).toHaveCount(0);
  await inspector
    .getByRole('button', { name: /^相手を開く・/ })
    .first()
    .click();
  await inspector.locator('summary').filter({ hasText: 'リンク設定' }).click();
  await expect(inspector.getByText(/原本の保存順/).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await inspector.waitFor({ state: 'detached' });
  const change = async (scope, text, after, group = false) => {
    const dialog = await search(scope, text);
    await dialog.getByLabel('置換後の文字').fill(after);
    await dialog.getByRole('button', { name: 'この置換を確認' }).click();
    const apply = dialog.getByRole('button', { name: '置換を適用' });
    if (group) {
      assert.ok(await apply.isDisabled());
      await dialog.getByRole('checkbox', { name: /RENAME GROUP/ }).check();
    }
    await apply.click();
    await dialog.waitFor({ state: 'detached' });
  };
  await change('コード名', 'Drill', 'Test');
  await edit.focus();
  await page.keyboard.press('ControlOrMeta+z');
  await change('コード名', 'Drill', 'Test');
  await change('ラベルグループ', 'Trial', 'First group', true);
  await change('ラベル値', 'Inside', 'Outside');
  await change('ラベルグループ', 'First group', 'Direction', true);
  const programChange = async (scope, text, after, preview) => {
    const dialog = await search(scope, text);
    await dialog.getByLabel('置換後の文字').fill(after);
    await dialog.getByRole('button', { name: 'すべて確認' }).click();
    const region = dialog.getByRole('region', { name: '置換の確認' });
    await region.getByText(preview).waitFor({ timeout: 5000 });
    const apply = dialog.getByRole('button', { name: '置換を適用' });
    assert.ok(await apply.isDisabled());
    await region.getByRole('checkbox', { name: /この作業文書だけ/ }).check();
    await apply.click();
    await dialog.waitFor({ state: 'detached' });
  };
  await programChange(
    'ボタンID',
    'trialKey',
    'phaseOwner',
    /BUTTON #"phaseOwner" STATE/,
  );
  await programChange('スクリプト', 'Selected', 'Tagged', /RENAME "Tagged"/);
  const changeId = () =>
    programChange('ボタンID', 'visitor', 'side2', /#"side2"/);
  await changeId();
  await edit.focus();
  await page.keyboard.press('ControlOrMeta+z');
  await changeId();
  await programChange('スクリプト', 'Lineout', 'Set', /コード「South Set」/);
  await programChange(
    'スクリプト',
    'Throw',
    'Feed',
    /ラベル「Outcome \/ South Feed」/,
  );
  assert.deepEqual(await readTimeline(), before);
  assert.deepEqual(JSON.parse(await fs.readFile(working, 'utf8')), original);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  const read = async () => JSON.parse(await fs.readFile(working, 'utf8'));
  await until(
    async () =>
      (await read()).layout.buttons.some(
        (b) => b.scriptIdentifier === 'side2' && b.name === 'South',
      ),
    'saved renamed native draft',
  );
  const saved = await read();
  const expected = original.layout.buttons.map((b) => {
    if (b.scriptIdentifier === 'visitor')
      return { ...b, name: 'South', scriptIdentifier: 'side2' };
    if (b.scriptIdentifier === 'sideText')
      return { ...b, scriptSource: '$side = #"side2"\nSHOW $side' };
    if (b.id === ids.codeId)
      return { ...b, scriptSource: b.scriptSource.replace('Lineout', 'Set') };
    if (b.id === ids.labelId)
      return { ...b, scriptSource: b.scriptSource.replace('Throw', 'Feed') };
    if (b.id === key('u'))
      return { ...b, name: 'Test', scriptIdentifier: 'phaseOwner' };
    if (b.scriptIdentifier === 'guarded')
      return {
        ...b,
        scriptSource: b.scriptSource
          .replace('trialKey', 'phaseOwner')
          .replace('Selected', 'Tagged'),
      };
    if (b.id === key('U'))
      return {
        ...b,
        name: 'Outside',
        scriptSource: 'RENAME GROUP "Direction"',
      };
    if (b.scriptIdentifier === 'phase') return { ...b, name: 'Outcome' };
    return b;
  });
  assert.deepEqual(saved.layout.buttons, expected);
  assert.deepEqual(saved.layout.nativeDraft, original.layout.nativeDraft);
  await page.getByRole('button', { name: 'コード', exact: true }).click();
  await checkNames(page, ids);
  for (const [name, value] of [
    ['sideText', 'South'],
    ['groupText', 'Outcome'],
  ]) {
    const source = saved.layout.buttons.find(
      (b) => b.scriptIdentifier === name,
    );
    assert.ok(
      (await control(page, source.id).getAttribute('title')).includes(
        'SHOW: ' + value,
      ),
    );
  }
  console.log(
    'PASS native output binding: edited names through SHOW, BUTTON and @; automatic label preview',
  );
  const pointer = await record(
    page,
    control(page, ids.codeId),
    control(page, ids.labelId),
    'South Set',
    ['Outcome', 'South Feed'],
  );
  const fixedPointer = await record(
    page,
    control(page, key('u')),
    control(page, key('U')),
    'Test',
    ['Direction', 'Outside'],
  );
  const guardedId = saved.layout.buttons.find(
    (b) => b.scriptIdentifier === 'guarded',
  ).id;
  await expect(control(page, guardedId)).toContainText('Waiting');
  const byState = await record(
    page,
    control(page, key('u')),
    control(page, guardedId),
    'Test',
    ['Setup', 'Tagged'],
  );
  const reopened = await openFile(source, working);
  await checkNames(reopened, ids);
  const shortcut = await record(reopened, 'c', 'Shift+C', 'South Set', [
    'Outcome',
    'South Feed',
  ]);
  const fixedKey = await record(reopened, 'u', 'Shift+U', 'Test', [
    'Direction',
    'Outside',
  ]);
  assert.notEqual(fixedKey.id, fixedPointer.id);
  console.log(
    'PASS native search: edge inspector, ID references, literal text, Undo, working title/value/group, click and assigned keys',
  );
  assert.notEqual(shortcut.id, pointer.id);
  assert.deepEqual(await fs.readFile(source), bytes);
  console.log(
    'PASS native batch: linked set refused, preview, Undo, ID names, saved pointer and shortcut clips',
  );
  return {
    source,
    working,
    bytes,
    saved,
    pointer,
    shortcut,
    fixedPointer,
    fixedKey,
    byState,
    ...ids,
  };
}

export async function verifyColdBatchNames(app, state, readTimeline) {
  const panel = app.windows().find((p) => p.url().includes('coding-panel'));
  await panel.close();
  const opened = app.waitForEvent('window', { timeout: 15000 });
  await app.evaluate(({ dialog, Menu }, path) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [path],
    });
    Menu.getApplicationMenu().getMenuItemById('open-code-window-file').click();
  }, state.source);
  const page = await opened;
  await page.getByRole('button', { name: 'コード', exact: true }).click();
  await checkNames(page, state);
  const { instances } = await readTimeline();
  for (const clip of [
    state.pointer,
    state.shortcut,
    state.fixedPointer,
    state.fixedKey,
    state.byState,
  ])
    assert.deepEqual(
      instances.find((scene) => scene.id === clip.id),
      clip,
    );
  assert.deepEqual(
    JSON.parse(await fs.readFile(state.working, 'utf8')),
    state.saved,
  );
  assert.deepEqual(await fs.readFile(state.source), state.bytes);
  console.log(
    'PASS cold native batch: reopened original, saved working names, times, IDs and label groups unchanged',
  );
}
