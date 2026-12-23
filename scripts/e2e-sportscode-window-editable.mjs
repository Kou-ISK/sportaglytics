import { concurrentLabels, pairedReview, soloLabels, soloReview } from './e2e-activation-label.mjs';
import { verifyColdBatchNames } from './e2e-native-batch-names.mjs';
import { workingDocument, reopenActiveDraft } from './e2e-native-working-path.mjs';
import { verifyColdUnassignedClicks } from './e2e-unassigned-native-clicks.mjs';
import { verifyDirectRecordingKeys } from './e2e-direct-recording-keys.mjs';
import { verifyPointerSavePlayback } from './e2e-workspace-key-focus.mjs';
import assert from 'node:assert/strict';
import { deliverFixtureToRunningApp } from './e2e-external-open-real.mjs';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fixtureH264Encoder } from './e2e-platform.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';
import { join } from 'node:path';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { assignRecordingKeys, verifyRecordingKeyRepair, verifySelectedLabelShortcut, verifyColdImportedLabel } from './e2e-code-window-recording-keys.mjs';

const expanded = process.argv.includes('--expanded-keys');
const fixture = expanded ? 'expanded-recording' : 'label-recording';
const importedActionKey = expanded ? 'Control+Shift+F8' : 'c';
const importedLabelKey = expanded ? 'Shift+>' : 'Shift+C';
const root = await fs.mkdtemp(join(tmpdir(), 'stg-code-window-editable-'));
const originalPath = join(root, '試合 コードウィンドウ.CWcode2SC');
const collisionPath = join(root, 'Existing.stcw');
let importedPath;
const editedPath = join(root, 'Edited.stcw');

const original = Buffer.from(
  (await fs.readFile(
    new URL(`../electron/src/sportscodeWindow/${fixture}.synthetic.b64`, import.meta.url),
    'utf8',
  )).trim(),
  'base64',
);
await fs.writeFile(originalPath, original);
await fs.writeFile(collisionPath, 'unrelated content');
let desktop;

async function until(check, description) {
  const deadline = Date.now() + 15000;
  do {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 60));
  } while (Date.now() < deadline);
  throw new Error('Timed out: ' + description);
}
try {
  desktop = await electron.launch(
    getElectronLaunchOptions(join(root, 'profile')),
  );
  const mainPage = await desktop.firstWindow();
  importedPath = await workingDocument(desktop, originalPath);
  await mainPage.evaluate(() =>
    localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
  );
  await mainPage.reload();
  await mainPage
    .getByText('新しいパッケージを作成', { exact: true })
    .waitFor({ timeout: 15000 });

  // Only substitute dialogs; actual native menu, IPC, worker, saving and
  // renderer reopening belong to the app.
  await desktop.evaluate(
    ({ dialog }, paths) => {
      const state = { open: 0, save: 0, warnings: [] };
      globalThis.__nativeDraftDialogs = state;
      dialog.showOpenDialog = async (...args) => {
        const filter = args.at(-1)?.filters?.[0]?.extensions;
        if (!filter?.includes('stcw') || !filter?.includes('CWcode2SC'))
          throw new Error('Code Window Open does not support both formats');
        if (state.open++ === 0) return {canceled:true, filePaths:[]};
        const path = state.open === 2 || state.reselectOriginal ? paths.originalPath : paths.editedPath;
        return { canceled: false, filePaths: [path] };
      };
      dialog.showMessageBox = async (...args) => {
        const { message } = args.at(-1);
        state.warnings.push(message);
        return { response: state.open === 1 ? 0 : 1 };
      };
      dialog.showSaveDialog = async () => {
        state.save++;
        const result = {filePath:paths.editedPath};
        return result;
      };
    },
    { originalPath, collisionPath, importedPath, editedPath },
  );
  await until(
    () =>
      desktop.evaluate(({ Menu }) =>
        Boolean(
          Menu.getApplicationMenu()?.getMenuItemById('open-code-window-file')
            ?.enabled,
        ),
      ),
    'open menu enabled',
  );
  const open = () =>
    desktop.evaluate(({ Menu }) =>
      Menu.getApplicationMenu()
        .getMenuItemById('open-code-window-file')
        .click(),
    );
  const dialogs = () => desktop.evaluate(() => globalThis.__nativeDraftDialogs);

  await open(); // Canceling the ordinary open dialog must leave no working file.
  await until(async () => (await dialogs()).open === 1, 'source chooser canceled');
  assert.equal((await dialogs()).save, 0);
  assert.deepEqual((await dialogs()).warnings, []);
  assert.equal(await fs.readFile(collisionPath,'utf8'), 'unrelated content');
  await assert.rejects(fs.access(importedPath), {code:'ENOENT'});

  // Open a real disposable match before using the detached code window.
  const match = join(root, 'Synthetic.stpkg');
  const rel = 'videos/sources/angle-1/01-video.mp4';
  await fs.mkdir(join(match, 'videos/sources/angle-1'), { recursive: true });
  await fs.mkdir(join(match, '.metadata'));
  execFileSync(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
    '-i', 'color=c=blue:s=320x180:d=12', '-c:v', fixtureH264Encoder,
    '-pix_fmt', 'yuv420p', join(match, rel)]);
  await fs.writeFile(join(match, '.metadata', 'config.json'), JSON.stringify({
    ...(process.argv.includes('--without-team-metadata') ? {} : { team1Name: 'Home', team2Name: 'Away' }),
    tightViewPath: rel, primaryAngleId: 'angle-1',
    angles: [{ id: 'angle-1', name: 'Main', sourceKind: 'local', relativePath: rel,
      clips: [{ id: 'c', sourceKind: 'local', relativePath: rel, gapBeforeSeconds: 0,
        timelineStartSeconds: 0, durationSeconds: 12 }] }],
  }));
  const timelineFile = join(match, 'timeline.json');
  await fs.writeFile(timelineFile, JSON.stringify({ version: 2, rows: [], instances: [] }));
  const waitTimeline = desktop.waitForEvent('window', { predicate: async (p) => {
    await p.waitForLoadState('domcontentloaded');
    return new URL(p.url()).hash === '#/timeline';
  }, timeout: 30000 });
  await desktop.evaluate(({ BrowserWindow }, path) => BrowserWindow.getAllWindows()[0]
    .webContents.send('open-package-directory', path), match);
  const timeline = await waitTimeline;
  await mainPage.waitForFunction(() => {
    const v = document.querySelector('#video_0_html5_api');
    return v instanceof HTMLVideoElement && v.duration > 0;
  }, undefined, { timeout: 30000 });

  const opened = desktop.waitForEvent('window', { timeout: 15000 });
  await desktop.evaluate(({Menu,BrowserWindow}) => Menu.getApplicationMenu().getMenuItemById('open-document').click(undefined,BrowserWindow.getFocusedWindow()));
  const code = await opened;
  // The source contains two identical names with exactly overlapping rectangles.
  const bottom = code.locator('[data-code-window-button="native-ref-3"]'),
    top = code.locator('[data-code-window-button="native-ref-4"]');
  const assertAppearance = async (page) => {
    const surface = page.locator('[data-code-window-button="native-ref-3"]');
    await surface.waitFor({ state: 'visible' });
    assert.equal(await surface.locator('[data-native-type-marker="diamond"]').count(), 1);
    assert.deepEqual(await surface.evaluate(async (el) => {
      const css = getComputedStyle(el);
      if (!css.backgroundImage.startsWith('url("data:image/png;base64,')) return null;
      const img = new Image();
      img.src = css.backgroundImage.slice(5, -2);
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const pixels = ctx.getImageData(0, 0, 2, 2).data;
      return {
        width: canvas.width, height: canvas.height, fit: css.backgroundSize,
        topLeft: [...pixels.slice(0, 4)],
        bottomLeft: [...pixels.slice(8, 12)],
        bottomRight: [...pixels.slice(12, 16)],
      };
    }), {
      width: 2, height: 2, fit: '100% 100%',
      topLeft: [240, 32, 5, 255], bottomLeft: [0, 0, 0, 0],
      bottomRight: [7, 69, 210, 255],
    });
    assert.deepEqual(await surface.evaluate((el) => {
      const css = getComputedStyle(el);
      const canvas = getComputedStyle(el.parentElement);
      return {
        fill: css.backgroundColor, border: css.borderTopWidth, size: css.fontSize,
        font: css.fontFamily.split(',').map((family) => family.trim().replaceAll('"', '')),
        alpha: css.opacity,
        name: el.textContent.trim(), canvas: canvas.backgroundColor,
      };
    }), {
      fill: 'rgba(51, 77, 102, 0.5)', border: '0px', size: '17.5px',
      font: ['stg-native-48-65-6c-76-65-74-69-63-61', 'Helvetica', 'sans-serif'],
      alpha: '0.8', name: '', canvas: 'rgb(26, 51, 77)',
    });
  };
  const assertSingleLineOverflow = async (window) => {
    const surface = window.locator('[data-code-window-button="native-ref-4"]');
    await surface.waitFor({ state: 'visible' });
    assert.deepEqual(await surface.evaluate((el) => {
      const title = el.querySelector('[data-code-window-title]');
      const buttonBounds = el.getBoundingClientRect();
      const textBounds = title.getBoundingClientRect();
      return {
        beyondLeft: textBounds.left < buttonBounds.left,
        beyondRight: textBounds.right > buttonBounds.right,
        whitespace: getComputedStyle(title).whiteSpace,
        overflowX: getComputedStyle(el).overflowX,
        interceptsNeighbor: getComputedStyle(title).pointerEvents !== 'none',
      };
    }), {
      beyondLeft: true, beyondRight: true, whitespace: 'nowrap',
      overflowX: 'visible', interceptsNeighbor: false,
    });
  };
  await assertAppearance(code);
  await assertSingleLineOverflow(code);
  await bottom.waitFor({ state: 'visible' });
  assert.deepEqual(await bottom.boundingBox(), await top.boundingBox());
  const assertArchivedArrow = async (page) => {
    const arrow = page.locator('path[data-native-link-from="3"][data-native-link-to="4"]');
    await arrow.waitFor({ state: 'attached' });
    assert.equal(await arrow.getAttribute('marker-end'), 'url(#native-source-arrow)');
    assert.ok(await arrow.evaluate((path) => path.getTotalLength()) > 1);
    assert.equal(await arrow.evaluate((path) => getComputedStyle(path).pointerEvents), 'none');
  };
  await assertArchivedArrow(code);
  assert.equal(
    await bottom.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return document
        .elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        ?.closest('[data-code-window-button]')
        ?.getAttribute('data-code-window-button');
    }),
    'native-ref-4',
  );
  await code.getByRole('combobox', { name: '取り込んだボタンを選ぶ' }).click();
  await code.getByRole('option', { name: '1. Same name', exact: true }).click();
  const name = code.getByRole('textbox', {
    name: 'ボタン名（自由入力）',
    exact: true,
  });
  assert.equal(await name.inputValue(), 'Same name');
  const assertSourceTiming = async (window) => {
    const settings = window.getByRole('region', { name: '取り込んだ録画設定' });
    await settings.waitFor({ state: 'visible' });
    assert.deepEqual(await settings.getByRole('definition').allTextContents(), [
      '3.125 秒',
      '0 秒',
      '無効',
    ]);
    assert.equal(
      await settings.getByText(/原本から読み取った設定/).isVisible(),
      true,
    );
    assert.equal(
      await settings.locator('input, button, select, textarea').count(),
      0,
    );
  };
  await assertSourceTiming(code);
  await name.fill('Edited anchor');
  await code.getByRole('tab', { name: '配置', exact: true }).click();
  await code
    .getByRole('spinbutton', { name: '高さ', exact: true })
    .fill('9999');
  assert.equal(
    await code
      .getByRole('spinbutton', { name: '高さ', exact: true })
      .inputValue(),
    '40',
  );
  await code.getByRole('tab', { name: /スクリプト/ }).click();
  assert.equal(
    await code
      .getByRole('textbox', { name: 'ボタンID', exact: true })
      .inputValue(),
    'anchor',
  );
  await code.keyboard.press('Escape');
  await code.getByRole('combobox', { name: '取り込んだボタンを選ぶ' }).click();
  await code.getByRole('option', { name: '2. Same name', exact: true }).click();
  await code.getByRole('button', { name: '録画ボタンとしてコピー…' }).click();
  await code.getByText('録画名：Edited anchor Scrum', { exact: true }).waitFor();
  await code.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await code.getByRole('button', { name: '録画ボタンとしてコピー…' }).click();
  const inspector = code.getByRole('dialog', { name: 'ボタン Inspector' });
  await inspector.getByRole('button', { name: '録画ボタンを追加', exact: true }).click();
  await inspector.waitFor({ state: 'hidden' });
  assert.equal(await code.getByRole('dialog').count(), 0, 'no modal can own editor shortcuts');
  // Dialog focus can return to the imported-button select, where undo/redo
  // intentionally yield to the focused control. Focus the editor's toolbar.
  const editMode = code.getByRole('button', { name: '編集', exact: true });
  await editMode.focus();
  const allButtons = code.locator('[data-code-window-button]');
  await until(async () => (await allButtons.count()) === 7, 'copy visible');
  await code.keyboard.press('ControlOrMeta+z');
  await until(async () => (await allButtons.count()) === 6, 'undo copied action');
  await editMode.focus();
  await code.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+Z' : 'Control+y');
  await until(async () => (await allButtons.count()) === 7, 'redo copied action');
  await code.getByRole('combobox', { name: '取り込んだボタンを選ぶ' }).click();
  await code.getByRole('option', { name: '3. Feed', exact: true }).click();
  await inspector.getByRole('button', { name: 'ラベルボタンとしてコピー…', exact: true }).click();
  await inspector.getByText('ラベルグループ：Set Piece', { exact: true }).waitFor();
  await inspector.getByText('ラベル値：Edited anchor Feed', { exact: true }).waitFor();
  await inspector.getByRole('button', { name: 'ラベルボタンを追加', exact: true }).click();
  await inspector.waitFor({ state: 'hidden' });
  await until(async () => (await allButtons.count()) === 8, 'local label copy visible');
  const pickImported = async (page, item) => {
    await page.getByRole('combobox', { name: '取り込んだボタンを選ぶ' }).click();
    await page.getByRole('option', { name: item, exact: true }).click();
  };
  const editAwayName = async (page, oldName, newName) => {
    await pickImported(page, '4. ' + oldName);
    await page.getByRole('textbox', { name: 'ボタン名（自由入力）', exact: true }).fill(newName);
    await page.keyboard.press('Escape');
  };
  await editAwayName(code, 'Away input', 'Away Club');
  await pickImported(code, '5. Away lineout');
  await inspector.getByRole('button', { name: '録画ボタンとしてコピー…' }).click();
  await inspector.getByText('録画名：Away Club Lineout', { exact: true }).waitFor();
  await inspector.getByRole('button', { name: '録画ボタンを追加', exact: true }).click();
  await inspector.waitFor({ state: 'hidden' });
  await pickImported(code, '6. Throw');
  await inspector.getByRole('button', { name: 'ラベルボタンとしてコピー…' }).click();
  await inspector.getByText('ラベル値：Away Club Throw', { exact: true }).waitFor();
  await inspector.getByRole('button', { name: 'ラベルボタンを追加', exact: true }).click();
  await inspector.waitFor({ state: 'hidden' });
  await until(async () => (await allButtons.count()) === 10, 'both teams have local code and label buttons');
  await verifyRecordingKeyRepair(code, inspector);
  await code.getByRole('button', { name: '別名保存' }).click();
  await until(
    async () =>
      fs.access(editedPath).then(
        () => true,
        () => false,
      ),
    'save edited draft',
  );
  if (process.argv.includes('--state-text'))
    await verifyPointerSavePlayback(desktop, code, mainPage, mainPage, until);

  const imported = JSON.parse(await fs.readFile(importedPath, 'utf8'));
  const edited = JSON.parse(await fs.readFile(editedPath, 'utf8'));
  assert.equal(imported.version, 4);
  assert.equal(edited.version, 4);
  const [local, localLabel, awayCode, awayLabel] = edited.layout.buttons.slice(imported.layout.buttons.length);
  assert.equal(edited.layout.buttons.length, imported.layout.buttons.length + 4);
  assert.equal(local.type, 'action');
  assert.equal(localLabel.type, 'label');
  assert.equal(localLabel.name, 'Original Group');
  assert.equal(localLabel.labelValue, 'Feed');
  assert.equal(localLabel.scriptSource, imported.layout.buttons[2].scriptSource);
  assert.deepEqual(edited.layout.buttons[2], imported.layout.buttons[2]);
  assert.equal(local.name, 'Same name');
  assert.equal(local.scriptSource, imported.layout.buttons[1].scriptSource);
  assert.equal(local.hotkey, 'C');
  assert.equal(localLabel.hotkey, 'Shift+C');
  if (expanded) {
    assert.deepEqual(awayCode.copiedShortcutEvent, imported.layout.buttons[4].nativeOrigin.shortcut);
    assert.deepEqual(awayLabel.copiedShortcutEvent, imported.layout.buttons[5].nativeOrigin.shortcut);
  } else {
    assert.equal(awayCode.copiedRecordingKey, 'C');
    assert.equal(awayLabel.copiedRecordingKey, 'Shift+C');
  }
  assert.equal(awayCode.hotkey, undefined);
  assert.equal(awayLabel.hotkey, undefined);
  for (const key of ['nativeOrigin', 'scriptIdentifier', 'lagTimeSeconds'])
    assert.equal(local[key], undefined);
  assert.deepEqual(edited.layout.buttons[1], imported.layout.buttons[1]);
  assert.equal(edited.layout.buttons[0].name, 'Edited anchor');
  assert.equal(edited.layout.buttons[0].id, imported.layout.buttons[0].id);
  assert.equal(edited.layout.buttons[0].type, 'native');
  assert.equal(
    edited.layout.buttons[0].y + edited.layout.buttons[0].height,
    imported.layout.canvasHeight,
  );
  assert.deepEqual(
    edited.layout.buttons[0].nativeOrigin.frame,
    imported.layout.buttons[0].nativeOrigin.frame,
  );
  assert.equal(
    edited.layout.buttons[1].scriptSource,
    '$s = BUTTON NAME "anchor"\nRENAME $s + " Scrum"\nSHOW $s',
  );
  assert.deepEqual(
    edited.layout.buttons[0].nativeOrigin.sourceTiming,
    imported.layout.buttons[0].nativeOrigin.sourceTiming,
  );
  assert.deepEqual(
    edited.layout.buttons[0].nativeOrigin.appearance,
    imported.layout.buttons[0].nativeOrigin.appearance,
  );
  assert.deepEqual(edited.layout.nativeDraft, imported.layout.nativeDraft);
  for (const [ref, value] of [[3, true], [4, false]]) {
    const origin = edited.layout.buttons.find((b) => b.nativeOrigin?.ref === ref)?.nativeOrigin;
    assert.equal(origin?.applyLabelBeforeDeactivations, value);
  }
  assert.deepEqual(await fs.readFile(originalPath), original);

  await code.close();
  const reopened = desktop.waitForEvent('window', { timeout: 15000 });
  await open();
  const nextCode = await reopened;
  // The imported title is explicitly hidden. Read back the preserved name
  // from the inspector, not from a text node that should not be on canvas.
  await nextCode
    .getByRole('combobox', { name: '取り込んだボタンを選ぶ' })
    .click({ timeout: 15000 });
  await nextCode
    .getByRole('option', { name: '1. Edited anchor', exact: true })
    .click();
  assert.equal(await nextCode.getByRole('textbox', {
    name: 'ボタン名（自由入力）', exact: true,
  }).inputValue(), 'Edited anchor');
  await nextCode.getByRole('tab', { name: '基本', exact: true }).click();
  await assertSourceTiming(nextCode);
  await assertArchivedArrow(nextCode);
  await nextCode.keyboard.press('Escape');
  await nextCode.getByRole('button', { name: 'コード', exact: true }).click();
  await assertAppearance(nextCode);
  await assertSingleLineOverflow(nextCode);
  const onCanvas = (button) => nextCode.locator('[data-code-window-button="' + button.id + '"]');
  const readTimeline = async () => {
    try {
      return JSON.parse(await fs.readFile(timelineFile, 'utf8'));
    } catch (error) {
      if (error instanceof SyntaxError) return null;
      throw error;
    }
  };
  const recordClip = async (action, label, name, value, { occurrence = 1, useKeys = false } = {}) => {
    const start = await mainPage.locator('#video_0_html5_api').evaluate((v) => v.currentTime);
    const toggleAction = () => useKeys ? nextCode.keyboard.press(action.id === awayCode.id ? importedActionKey : 'c') : onCanvas(action).click();
    if (useKeys) await nextCode.bringToFront();
    await toggleAction();
    await timeline.bringToFront();
    await timeline.keyboard.press('Space');
    await mainPage.waitForFunction((minimum) => {
      const v = document.querySelector('#video_0_html5_api');
      return v instanceof HTMLVideoElement && v.currentTime > minimum;
    }, start + .5);
    await timeline.keyboard.press('Space');
    await mainPage.waitForFunction(() => document.querySelector('#video_0_html5_api')?.paused);
    if (useKeys) {
      await nextCode.bringToFront();
      await nextCode.keyboard.press(label.id === awayLabel.id ? importedLabelKey : 'Shift+C');
    } else {
      await onCanvas(label).click();
    }
    await toggleAction();
    await until(async () => {
      const saved = await readTimeline();
      return saved?.instances.filter((i) => i.actionName === name &&
        i.endTime > i.startTime &&
        i.labels?.some((tag) => tag.group === 'Set Piece' && tag.name === value)
      ).length === occurrence;
    }, 'persisted ' + name + ' with ' + value);
  };
  await recordClip(local, localLabel, 'Edited anchor Scrum', 'Edited anchor Feed', { useKeys: true });
  // The manual keys won the collision above. Free the pair for the imported
  // copies, then dispatch the very same keys without touching either copy.
  await nextCode.getByRole('button', { name: '編集', exact: true }).click();
  await assignRecordingKeys(nextCode, nextCode.getByRole('dialog', { name: 'ボタン Inspector' }), { letter: 'v', current: 'C', ...(expanded ? {actionKey:'Control+Shift+F6', labelKey:'Shift+Equal'} : {}) });
  await nextCode.getByRole('button', { name: '保存', exact: true }).click();
  await until(async () => JSON.parse(await fs.readFile(editedPath, 'utf8')).layout.buttons.find(b => b.id === localLabel.id)?.hotkey === (expanded ? 'Shift+Plus' : 'Shift+V'), 'changed manual key on disk');
  if (process.argv.includes('--state-text'))
    await verifyPointerSavePlayback(desktop, nextCode, mainPage, timeline, until);
  await nextCode.getByRole('button', { name: 'コード', exact: true }).click();
  if (expanded) {
    // Exercise Chromium focus in the active recording window with the same
    // chords used immediately below. Synthetic composition is a separate check.
    const beforeTyping = await readTimeline();
    await nextCode.evaluate(() => {
      const input = document.createElement('input');
      input.setAttribute('aria-label', 'Synthetic keyboard focus');
      document.body.appendChild(input);
      input.focus();
    });
    const input = nextCode.getByRole('textbox', { name: 'Synthetic keyboard focus' });
    await input.press(importedActionKey);
    await input.press(importedLabelKey);
    assert.equal(await input.inputValue(), '>');
    await input.evaluate(element => element.remove());
    assert.equal(await nextCode.evaluate(() => {
      const event = new KeyboardEvent('keydown', {
        code: 'F8', key: 'F8', ctrlKey: true, shiftKey: true, isComposing: true, bubbles: true, cancelable: true,
      });
      return window.dispatchEvent(event);
    }), true);
    assert.deepEqual(await readTimeline(), beforeTyping);
  }
  await recordClip(awayCode, awayLabel, 'Away Club Lineout', 'Away Club Throw', { useKeys: true });
  await nextCode.getByRole('button', { name: '編集', exact: true }).click();
  await editAwayName(nextCode, 'Away Club', 'New Away Club');
  await nextCode.getByRole('button', { name: 'コード', exact: true }).click();
  await recordClip(awayCode, awayLabel, 'New Away Club Lineout', 'New Away Club Throw');
  await recordClip(local, localLabel, 'Edited anchor Scrum', 'Edited anchor Feed', { occurrence: 2 });
  const expectedByRow = [
    ['Away Club Lineout', 'Away Club Throw'],
    ['Edited anchor Scrum', 'Edited anchor Feed'],
    ['New Away Club Lineout', 'New Away Club Throw'],
  ];
  const expectedSequence = [expectedByRow[1], expectedByRow[0], expectedByRow[2], expectedByRow[1]];
  const assertSaved = async () => {
    const { rows, instances } = await readTimeline();
    assert.deepEqual(rows.map((row) => row.name).sort(), expectedByRow.map(([row]) => row));
    assert.deepEqual([...instances].sort((a, b) => a.startTime - b.startTime).map((i) => {
      assert.ok(i.endTime > i.startTime);
      assert.equal(i.labels.length, 1);
      assert.equal(i.labels[0].group, 'Set Piece');
      return [i.actionName, i.labels[0].name];
    }), expectedSequence);
  };
  await assertSaved();
  const afterLabel = await verifySelectedLabelShortcut({ code: nextCode, timeline, readTimeline, until, manualLabelKey: expanded ? 'Shift+Equal' : 'Shift+V' });
  await nextCode.close();
  // The same native archive may only be opened after app-level OS delivery
  // (or the actual file chooser), not from an unrelated renderer path.
  assert.equal(
    await mainPage.evaluate(
      (path) => window.electronAPI.codeWindow.loadFile(path),
      originalPath,
    ),
    null,
  );
  const beforeExternal = await dialogs();
  const useInstalledHandoff =
    (process.platform === 'win32' && process.env.E2E_WINDOWS_REAL_HANDOFF === '1') ||
    (process.platform === 'darwin' && Boolean(process.env.E2E_APP_PATH));
  const openedFromOs = desktop.waitForEvent('window', { timeout: 15000 });
  await desktop.evaluate(
    ({ app }, { originalPath, useInstalledHandoff }) => {
      if (useInstalledHandoff) return;
      if (process.platform === 'darwin') {
        app.emit('open-file', { preventDefault() {} }, originalPath);
      } else {
        app.emit('second-instance', {}, [process.execPath, originalPath]);
      }
    },
    { originalPath, useInstalledHandoff },
  );
  if (useInstalledHandoff) {
    deliverFixtureToRunningApp(originalPath, join(root, 'profile'));
  }
  const importedWindow = await openedFromOs;
  await assertAppearance(importedWindow);
  assert.equal((await dialogs()).open, beforeExternal.open);
  assert.deepEqual((await dialogs()).warnings.slice(beforeExternal.warnings.length),
    []);
  assert.deepEqual(JSON.parse(await fs.readFile(importedPath, 'utf8')), imported);
  assert.deepEqual(await fs.readFile(originalPath), original);
  assert.equal(
    await mainPage.evaluate(
      (path) => window.electronAPI.codeWindow.loadFile(path),
      originalPath,
    ),
    null,
  );
  await importedWindow.getByRole('combobox', {name:'取り込んだボタンを選ぶ'}).click();
  await importedWindow.getByRole('option', {name:'1. Same name', exact:true}).click();
  await importedWindow.getByRole('textbox', {name:'ボタン名（自由入力）',exact:true}).fill('Persistent native edit');
  await importedWindow.keyboard.press('Escape');
  let active = await reopenActiveDraft(desktop, importedWindow, open);
  assert.deepEqual(JSON.parse(await fs.readFile(importedPath,'utf8')), imported);
  if(process.argv.includes('--recovery')){
    await desktop.close();
    desktop = await electron.launch(getElectronLaunchOptions(join(root,'profile'),[originalPath]));
    active=desktop.windows().find(p=>p.url().includes('coding-panel')) ?? await desktop.waitForEvent('window',{
      predicate:async p=>{await p.waitForLoadState('domcontentloaded');return p.url().includes('coding-panel');}
    });
    const recover=active.getByRole('button',{name:'編集を復元',exact:true});
    await recover.waitFor({timeout:12000});
    for(const mode of ['編集','Report','編集']){
      await active.getByRole('button',{name:mode,exact:true}).click();
      await recover.waitFor({timeout:3000});
      assert.equal(await active.getByRole('combobox',{name:'取り込んだボタンを選ぶ'}).count(),0);
      assert.equal(await active.getByRole('button',{name:'割当を編集'}).count(),0);
      assert.equal(await active.getByRole('button',{name:'保存',exact:true}).isDisabled(),true);
    }
    await recover.click();
    await active.getByRole('combobox',{name:'取り込んだボタンを選ぶ'}).click();
    await active.getByRole('option',{name:'1. Persistent native edit',exact:true}).click();
    assert.deepEqual(JSON.parse(await fs.readFile(importedPath,'utf8')), imported);
    await active.keyboard.press('Escape');
    console.log('PASS local recovery after process exit, explicit restore, no automatic source write');
  }
  await active.getByRole('button', {name:'保存',exact:true}).click();
  await until(async () => JSON.parse(await fs.readFile(importedPath,'utf8')).layout.buttons[0].name === 'Persistent native edit','normal Save updated only working document');
  await active.close();
  // Quit and start with a fresh renderer so the rows have to come from disk.
  await desktop.close();
  desktop = await electron.launch(getElectronLaunchOptions(join(root, 'profile'), [originalPath]));
  const matchHome = await desktop.firstWindow();
  await matchHome.getByText('新しいパッケージを作成', { exact: true }).waitFor({ timeout: 15000 });
  const restoredCode = desktop.windows().find(p => p.url().includes('coding-panel')) ?? await desktop.waitForEvent('window',{
    predicate:async p=>{await p.waitForLoadState('domcontentloaded');return p.url().includes('coding-panel');}
  });
  await restoredCode.getByRole('combobox',{name:'取り込んだボタンを選ぶ'}).click();
  await restoredCode.getByRole('option',{name:'1. Persistent native edit',exact:true}).click();
  await restoredCode.close();
  assert.deepEqual(await fs.readFile(originalPath),original);
  console.log('Native file: general File Open, Save and cold re-open from the same original preserved edits');
  const droppedWindow = desktop.waitForEvent('window', {predicate: async p => {
    await p.waitForLoadState('domcontentloaded'); return p.url().includes('coding-panel');
  }});
  await matchHome.bringToFront();
  const drag = await matchHome.context().newCDPSession(matchHome);
  const data = {items: [], files:[originalPath], dragOperationsMask:1};
  try {
    for (const type of ['dragEnter','dragOver','drop']) {
      await drag.send('Input.dispatchDragEvent', {type,x:40,y:40,data});
    }
  } finally { await drag.detach(); }
  const dropped = await droppedWindow;
  await dropped.getByRole('combobox',{name:'取り込んだボタンを選ぶ'}).click();
  await dropped.getByRole('option',{name:'1. Persistent native edit',exact:true}).click();
  await dropped.close();
  console.log('Native file: dropping the original opened the same saved working document');
  const matchTimeline = desktop.waitForEvent('window', { predicate: async (page) => {
    await page.waitForLoadState('domcontentloaded');
    return new URL(page.url()).hash === '#/timeline';
  }, timeout: 30000 });
  await desktop.evaluate(({ app }, filePath) => {
    app.emit('open-file', { preventDefault() {} }, filePath);
  }, match);
  const reopenedMatch = await matchTimeline;
  for (const [rowName] of expectedByRow)
    await reopenedMatch.getByText(rowName, { exact: true }).first().waitFor({ timeout: 15000 });
  assert.deepEqual((await readTimeline()).instances, afterLabel.instances);
  await verifyColdImportedLabel({
    desktop, editedPath, open, afterLabel, reopenedMatch, until, readTimeline, importedLabelKey,
  });
  if (expanded) {
    const freshNative = join(root, 'Another.CWcode2SC');
    await fs.writeFile(freshNative, original);
    const clicks = await verifyDirectRecordingKeys({
      desktop, root, originalPath:freshNative, editedPath, open, until, readTimeline, timeline: reopenedMatch, main: matchHome,
    });
    await desktop.close();
    desktop = await electron.launch(getElectronLaunchOptions(join(root, 'profile'), [match]));
    await verifyColdUnassignedClicks(desktop, clicks, until, readTimeline);
    if (clicks.batch) await verifyColdBatchNames(desktop, clicks.batch, readTimeline);
    if (process.argv.includes('--state-text')) {
      const copy = join(root, 'State copy.stcw');
      const bytes = await fs.readFile(copy);
      const rows = (await readTimeline()).instances;
      const markers = rows.filter(c => c.actionName === 'Marker');
      assert.equal(markers.length, 4);
      markers.sort((a, b) => a.startTime - b.startTime);
      assert.deepEqual(markers.map(c => c.labels), [concurrentLabels, pairedReview, soloLabels, soloReview]);
      const resumed = rows.filter(c => c.memo === 'i g');
      assert.equal(resumed.length, 1);
      assert.equal(resumed[0].actionName, 'Pitch');
      assert.deepEqual(resumed[0].labels, [{ group: 'Play', name: 'Pass' }]);
      await desktop.close();
      desktop = await electron.launch(getElectronLaunchOptions(join(root, 'profile'), [copy]));
      const panels = () => desktop.windows().filter(p => p.url().includes('#/coding-panel'));
      await until(() => panels().length === 1, 'one panel for a cold STCW launch');
      const panel = panels()[0];
      await panel.getByRole('combobox', { name: '取り込んだボタンを選ぶ' }).waitFor();
      assert.equal(await panel.getByRole('button', { name: '編集', exact: true })
        .getAttribute('aria-pressed'), 'true');
      assert.deepEqual(await fs.readFile(copy), bytes);
      console.log('PASS cold STCW in Edit after committed resume');
    }
  }
  assert.deepEqual(await fs.readFile(originalPath), original);
  console.log('PASS imported shortcuts', importedActionKey, importedLabelKey, 'recording, Save As and cold-open label');
  console.log(
    'Sportscode Code Window: chooser, cancellation, no-overwrite, editable draft, Save As, reopening and OS import passed',
  );
} finally {
  await desktop?.close().catch(() => undefined);
  await fs.rm(root, { recursive: true, force: true });
}
