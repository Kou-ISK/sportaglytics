import { pressHostedMacKey } from './e2e-hosted-mac-key.mjs';
import { verifyOtherPackageFocus } from './e2e-code-window-package-focus.mjs';
import { workingDocument } from './e2e-native-working-path.mjs';
import { verifyUnassignedNativeClicks } from './e2e-unassigned-native-clicks.mjs';
import { verifyNativeButtonTiming } from './e2e-native-button-timing.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';

export async function verifyDirectRecordingKeys({
  desktop,
  root,
  originalPath,
  editedPath,
  open,
  until,
  readTimeline,
  timeline,
  main,
}) {
  const codingPage = () =>
    desktop.windows().find((p) => p.url().includes('coding-panel'));
  const openFile = async (source, destination) => {
    const previous = codingPage();
    if (previous) await previous.close();
    await desktop.evaluate(
      ({ dialog }, [filePath, target]) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [filePath],
        });
        dialog.showMessageBox = async () => ({ response: 1 });
        dialog.showSaveDialog = async () => ({
          canceled: false,
          filePath: target,
        });
      },
      [source, destination],
    );
    const opened = desktop.waitForEvent('window', { timeout: 15000 });
    await open();
    const page = await opened;
    await page.getByRole('button', { name: 'コード', exact: true }).click();
    return page;
  };
  const read = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
  const nativeKeys = new Set(['Space', 'Shift+>', 'Control+Shift+F8']);
  const pressKey = (surface, key) => nativeKeys.has(key)
    ? pressHostedMacKey(desktop, surface, key)
    : surface.keyboard.press(key);
  const record = async (page, action, labelButton, name, label) => {
    const activate = (control) => typeof control === 'string' ? pressKey(page, control) : control.click();
    const before = await readTimeline();
    await page.bringToFront();
    await activate(action);
    const start = await main
      .locator('#video_0_html5_api')
      .evaluate((v) => v.currentTime);
    await timeline.bringToFront();
    await pressKey(timeline, 'Space');
    await main.waitForFunction(
      (t) => document.querySelector('#video_0_html5_api')?.currentTime > t,
      start + 0.35,
    );
    await pressKey(timeline, 'Space');
    await main.waitForFunction(
      () => document.querySelector('#video_0_html5_api')?.paused,
    );
    await page.bringToFront();
    await activate(labelButton);
    await activate(action);
    await until(
      async () =>
        (await readTimeline())?.instances.length ===
        before.instances.length + 1,
      'one new scene from the original button',
    );
    const after = await readTimeline();
    const clip = after.instances.find(
      (c) => !before.instances.some((old) => old.id === c.id),
    );
    assert.equal(clip.actionName, name);
    assert.ok(clip.endTime > clip.startTime);
    assert.deepEqual(
      clip.labels.map((l) => [l.group, l.name]),
      [label],
    );
    for (const old of before.instances)
      assert.deepEqual(
        after.instances.find((c) => c.id === old.id),
        old,
      );
    return clip;
  };
  const manualPage = await openFile(editedPath, editedPath);
  const manualKeys = (await read(editedPath)).layout.buttons
    .filter((b) => b.hotkey)
    .map((b) => b.hotkey);
  assert.ok(
    manualKeys.includes(
      process.platform === 'darwin'
        ? 'Control+Shift+F6'
        : 'CommandOrControl+Shift+F6',
    ),
  );
  assert.ok(manualKeys.includes('Shift+Plus'));
  await record(
    manualPage,
    'Control+Shift+F6',
    'Shift+Equal',
    'Edited anchor Scrum',
    ['Set Piece', 'Edited anchor Feed'],
  );
  const native = await workingDocument(desktop, originalPath);
  const page = await openFile(originalPath, native);
  const imported = await read(native);
  assert.equal(imported.layout.buttons.length, 6);
  assert.ok(
    imported.layout.buttons.every((b) => b.type === 'native' && !b.hotkey),
  );
  assert.equal(
    imported.layout.buttons.filter((b) => b.nativeOrigin.shortcut).length,
    2,
  );
  const action = 'Control+Shift+F8',
    label = 'Shift+>';
  const attributes = imported.layout.buttons.map(
    (b) => b.nativeOrigin.shortcut,
  );
  const beforeTyping = await readTimeline();
  await page.evaluate(() => {
    const field = document.createElement('input');
    field.setAttribute('aria-label', 'Synthetic focused input');
    document.body.appendChild(field);
    field.focus();
  });
  const field = page.getByRole('textbox', { name: 'Synthetic focused input' });
  await page.bringToFront();
  await field.focus();
  await pressKey(page, action);
  await pressKey(page, label);
  assert.equal(await field.inputValue(), '>');
  await field.evaluate((el) => el.remove());
  assert.equal(
    await page.evaluate(() =>
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          code: 'F8',
          key: 'F8',
          ctrlKey: true,
          shiftKey: true,
          isComposing: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
    ),
    true,
  );
  await page.keyboard.press('F7');
  assert.deepEqual((await readTimeline()).instances, beforeTyping.instances);
  await record(page, action, label, 'Away input Lineout', [
    'Set Piece',
    'Away input Throw',
  ]);
  const movie = main.locator('#video_0_html5_api');
  await page.getByRole('button', {name:'ラベル', exact:true}).click();
  await page.getByRole('button', {name:'コード', exact:true}).click();
  await pressKey(page, 'Space');
  await main.waitForFunction(() => !document.querySelector('#video_0_html5_api').paused);
  await pressKey(page, 'Space');
  await main.waitForFunction(() => document.querySelector('#video_0_html5_api').paused);
  for (const surface of [main, timeline]) {
    await record(surface, action, label, 'Away input Lineout', ['Set Piece','Away input Throw']);
  }
  console.log('PASS hosted macOS key-down and key-up: actual Space, Ctrl+Shift+F8 and Shift+period through three windows; one persisted scene and grouped label per recording');
  await verifyOtherPackageFocus({desktop, root, main, page, action, label, until, readTimeline});
  const savedInCodeMode = (await readTimeline()).instances;
  await page.getByRole('button', {name:'編集', exact:true}).click();
  for (const surface of [main, timeline]) {
    await surface.bringToFront();
    await pressKey(surface, action);
    await pressKey(surface, label);
    await pressKey(surface, action);
  }
  await page.getByRole('button', {name:'コード', exact:true}).click();
  assert.deepEqual((await readTimeline()).instances, savedInCodeMode);
  assert.equal(await movie.evaluate(v => v.paused), true);
  console.log('Code Window focus: pointer mode selection returned Space to playback; native recording from movie and Timeline saved the correct scene and grouped label');
  assert.deepEqual(
    (await read(native)).layout.buttons.map((b) => b.nativeOrigin.shortcut),
    attributes,
  );
  const reopened = await openFile(native, native);
  const beforeSelected = await readTimeline();
  const selected = beforeSelected.instances.find(
    (i) => i.actionName === 'Away Club Lineout',
  );
  await timeline.getByTestId('timeline-instance-' + selected.id).click();
  await reopened.getByRole('button', { name: 'ラベル', exact: true }).click();
  await pressKey(reopened, label);
  await until(
    async () =>
      (await readTimeline()).instances
        .find((i) => i.id === selected.id)
        .labels.some((l) => l.name === 'Away input Throw'),
    'original label after reopen',
  );
  const duplicate = join(root, 'Duplicate.CWcode2SC');
  const bytes = Buffer.from(
    await fs.readFile(
      new URL(
        '../electron/src/sportscodeWindow/duplicate-recording.synthetic.b64',
        import.meta.url,
      ),
      'utf8',
    ),
    'base64',
  );
  await fs.writeFile(duplicate, bytes);
  const repeated = await openFile(duplicate, join(root, 'Duplicate.stcw'));
  await repeated.getByText(/使用できないキー割当/).click();
  assert.equal(await repeated.getByText(/ボタン間で同じキーが重複/).count(), 2);
  const beforeDuplicate = await readTimeline();
  const claimed = await repeated.evaluate(() => {
    const event = new KeyboardEvent('keydown', {
      key: 'F8',
      code: 'F8',
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    return !window.dispatchEvent(event);
  });
  assert.equal(claimed, false);
  await pressKey(repeated, action);
  assert.deepEqual(await readTimeline(), beforeDuplicate);
  assert.deepEqual(await fs.readFile(duplicate), bytes);
  console.log(
    'PASS direct native assigned buttons: multiple modifiers, recording, selection, focus, duplicates, reopen',
  );
  console.log('PASS hosted macOS edit mode, reopened selected-label and duplicate native key against saved timeline state');
  await verifyNativeButtonTiming({root, openFile, timeline, main, readTimeline, until});
  return verifyUnassignedNativeClicks({desktop, root, openFile, record, readTimeline});
}
