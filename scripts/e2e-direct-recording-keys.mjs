import { verifyWorkspaceFocus } from './e2e-workspace-key-focus.mjs';
import { verifyNativeRecordingFields } from './e2e-native-recording-fields.mjs';
import { focusShortcutWindow, verifyOtherPackageFocus } from './e2e-code-window-package-focus.mjs';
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
  const openFile = async (source, destination, inspect) => {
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
    if (inspect) await inspect(page);
    await page.getByRole('button', { name: 'コード', exact: true }).click();
    return page;
  };
  const read = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
  const record = async (
    page, action, labelButton, name, label, labelAfterClose = false,
  ) => {
    const activate = (control) => typeof control === 'string' ? page.keyboard.press(control) : control.click();
    const before = await readTimeline();
    await focusShortcutWindow(desktop, page, until);
    await activate(action);
    const start = await main
      .locator('#video_0_html5_api')
      .evaluate((v) => v.currentTime);
    await focusShortcutWindow(desktop, timeline, until);
    await timeline.keyboard.press('Space');
    await main.waitForFunction(
      (t) => document.querySelector('#video_0_html5_api')?.currentTime > t,
      start + 0.35,
    );
    await timeline.keyboard.press('Space');
    await main.waitForFunction(
      () => document.querySelector('#video_0_html5_api')?.paused,
    );
    await focusShortcutWindow(desktop, page, until);
    if (!labelAfterClose) await activate(labelButton);
    await activate(action);
    await until(
      async () =>
        (await readTimeline())?.instances.length ===
        before.instances.length + 1,
      'one new scene from the original button',
    );
    if (labelAfterClose) {
      const saved = await readTimeline();
      const target = saved.instances.find(
        (item) => !before.instances.some((old) => old.id === item.id),
      );
      assert.ok(target && !target.labels?.length);
      await activate(labelButton);
      await activate(labelButton);
      await until(
        async () =>
          (await readTimeline()).instances
            .find((item) => item.id === target.id)
            ?.labels?.some(
              (item) => item.group === label[0] && item.name === label[1],
            ),
        'native label saved on the just-finished code',
      );
    }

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
  const action = 'Control+Shift+F8',
    label = 'Shift+>';
  // Only the synthetic test profile is changed. Check that the camera
  // bindings reached Timeline before the native file is opened.
  const originalKeys = await main.evaluate(async ([action, label]) => {
    const settings = await window.electronAPI.loadSettings();
    const hotkeys = settings.hotkeys;
    settings.hotkeys = hotkeys.map(key =>
      key.id === 'toggle-angle1' ? { ...key, key: action } :
      key.id === 'toggle-angle2' ? { ...key, key: label } : key);
    if (!await window.electronAPI.saveSettings(settings)) throw Error('Camera shortcut setup failed');
    return hotkeys;
  }, [action, label]);
  await timeline.evaluate(([action, label]) => new Promise((resolve, reject) => {
    const api = window.electronAPI.timelineWindow;
    const timeout = setTimeout(() => {
      off();
      reject(Error('Expected both camera shortcuts in Timeline'));
    }, 10000);
    const off = api.onSync(({hotkeys}) => {
      if (hotkeys.some(k => k.id === 'toggle-angle1' && k.key === action) &&
          hotkeys.some(k => k.id === 'toggle-angle2' && k.key === label)) {
        clearTimeout(timeout);
        off();
        resolve();
      }
    });
    api.sendCommand({ type: 'request-sync' });
  }), [action, label]);
  const page = await openFile(originalPath, native, process.argv.includes('--state-text')
    ? page => verifyWorkspaceFocus({desktop,main,timeline,page,until,readTimeline,action,label})
    : undefined);
  const imported = await read(native);
  assert.equal(imported.layout.buttons.length, 6);
  assert.ok(
    imported.layout.buttons.every((b) => b.type === 'native' && !b.hotkey),
  );
  assert.equal(
    imported.layout.buttons.filter((b) => b.nativeOrigin.shortcut).length,
    2,
  );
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
  await field.press(action);
  await field.press(label);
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
  await record(
    timeline, action, label, 'Away input Lineout',
    ['Set Piece', 'Away input Throw'], true,
  );
  console.log('Native post-recording label: original key twice applied one grouped label to the just-finished instance');
  const movie = main.locator('#video_0_html5_api');
  await page.getByRole('button', {name:'ラベル', exact:true}).click();
  await page.getByRole('button', {name:'コード', exact:true}).click();
  await page.keyboard.press('Space');
  await main.waitForFunction(() => !document.querySelector('#video_0_html5_api').paused);
  await page.keyboard.press('Space');
  await main.waitForFunction(() => document.querySelector('#video_0_html5_api').paused);
  if(process.argv.includes('--fullscreen-code')){
    await focusShortcutWindow(desktop, main, until);
    await movie.hover();
    await main.getByRole('button',{name:'全画面表示',exact:true}).first().click();
    await main.waitForFunction(()=>Boolean(document.fullscreenElement));
    await main.keyboard.press('Space');
    await main.waitForFunction(()=>!document.querySelector('#video_0_html5_api').paused);
    await main.keyboard.press('Space');
    await main.waitForFunction(()=>document.querySelector('#video_0_html5_api').paused);
    await record(main, action, label, 'Away input Lineout', ['Set Piece','Away input Throw']);
    assert.equal(await main.evaluate(()=>!!document.fullscreenElement),true);
    await main.evaluate(()=>document.exitFullscreen());
    console.log('PASS fullscreen pointer, Space and recorded code/label shortcuts');
  }
  for (const surface of [main, timeline]) {
    await record(surface, action, label, 'Away input Lineout', ['Set Piece','Away input Throw']);
  }
  await verifyOtherPackageFocus({desktop, root, main, timeline, page, action, label, until, readTimeline});
  const savedInCodeMode = (await readTimeline()).instances;
  await page.getByRole('button', {name:'編集', exact:true}).click();
  for (const surface of [main, timeline]) {
    await focusShortcutWindow(desktop, surface, until);
    await surface.keyboard.press(action);
    await surface.keyboard.press(label);
    await surface.keyboard.press(action);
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
  await reopened.keyboard.press(label);
  await until(
    async () =>
      (await readTimeline()).instances
        .find((i) => i.id === selected.id)
        .labels.some((l) => l.name === 'Away input Throw'),
    'original label after reopen',
  );
  assert.equal(await main.evaluate(async hotkeys => {
    const settings = await window.electronAPI.loadSettings();
    return window.electronAPI.saveSettings({ ...settings, hotkeys });
  }, originalKeys), true);
  console.log('PASS exact imported code and label keys override both camera shortcuts across focus and reopen');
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
  await repeated.keyboard.press(action);
  assert.deepEqual(await readTimeline(), beforeDuplicate);
  assert.deepEqual(await fs.readFile(duplicate), bytes);
  console.log(
    'PASS direct native assigned buttons: multiple modifiers, recording, selection, focus, duplicates, reopen',
  );
  await verifyNativeButtonTiming({desktop, root, openFile, timeline, main, readTimeline, until});
  const { reactiveClip, batch } = await verifyNativeRecordingFields({desktop, root, openFile, timeline, main, readTimeline, until, record});
  const clicks = await verifyUnassignedNativeClicks({desktop, root, openFile, record, readTimeline});
  return { ...clicks, reactiveClip, batch };
}
