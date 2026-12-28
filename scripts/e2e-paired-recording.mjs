import assert from 'node:assert/strict';
import { writeSync } from 'node:fs';
import { cp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { openArchivedFields } from './e2e-native-recording-fields.mjs';
import { review } from './e2e-observe-report.mjs';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

async function pairedSeek(desktop, timeline, until) {
  const video = (await desktop.firstWindow()).locator('#video_0_html5_api');
  const seek = async (time, track = timeline, screen = video) => {
    await track.evaluate(
      (t) =>
        window.electronAPI.timelineWindow.sendCommand({
          type: 'seek',
          time: t,
        }),
      time,
    );
    await until(
      () =>
        screen.evaluate(
          (v, t) =>
            v.paused && !v.seeking && Math.abs(v.currentTime - t) < 0.04,
          time,
        ),
      'paired seek ' + time,
    );
  };
  return { video, seek };
}

// Different saved documents can reuse every button ID, row and key. The
// actual application owns focus, time sampling, history and disk persistence.
export async function pairedRecording(options) {
  try {
    return await exercisePair(options);
  } catch (error) {
    // Preserve the failure boundary even when the caller's Quit blocks.
    writeSync(2, 'FAIL paired recording before cleanup\n');
    throw error;
  }
}

async function exercisePair({
  desktop,
  root,
  openFile,
  disk,
  timeline,
  until,
}) {
  const paths = ['North', 'South', 'West'].map((name) =>
    join(root, name + '.stcw'),
  );
  const originals = ['North', 'South', 'West'].map((name) =>
    JSON.stringify({
      version: name === 'South' ? 3 : 8,
      layout: {
        id: 'shared',
        name,
        report:
          name === 'West'
            ? {
                cards: [
                  {
                    id: 'share',
                    title: 'Direction share',
                    width: 1,
                    definition: {
                      row: 'Shared play',
                      population: 'row',
                      eligible: [],
                      success: [{ group: 'Direction', name: 'West' }],
                    },
                  },
                ],
              }
            : undefined,
        canvasWidth: 400,
        canvasHeight: 240,
        buttons: [
          { id: 'same', name: 'Shared play', type: 'action', hotkey: 'k' },
          { id: 'next', name: 'Other play', type: 'action', hotkey: 'u' },
          {
            id: 'stamp',
            name: 'Direction',
            type: 'label',
            labelValue: name === 'West' ? 'Unresolved' : name,
            scriptSource:
              name === 'West'
                ? 'IF (BUTTON #"Side" STATE = 1, RENAME "West", RENAME "Idle")'
                : undefined,
            hotkey: 'g',
          },
          ...(name === 'West'
            ? [
                {
                  id: 'side',
                  name: 'Phase',
                  type: 'toggle',
                  hotkey: 't',
                  scriptIdentifier: 'Side',
                  scriptSource:
                    '$s = ($this_button)\nIF (BUTTON $s STATE = 1, BUTTON COLOR #"ink")',
                },
              ]
            : []),
          ...(name === 'South'
            ? []
            : [
                {
                  id: 'swatch',
                  name: 'Direction key',
                  type: 'inactive',
                  scriptIdentifier: 'ink',
                  color: '#228866',
                },
                {
                  id: 'movie',
                  name: 'Recorded plays',
                  type: 'movie',
                  scriptSource:
                    '$p = INSTANCES WHERE ROW = "Shared play"\nSHOW COUNT $p\nSHOW $p',
                },
              ]),
        ].map((b, i) => ({
          ...b,
          x: b.type === 'inactive' || b.type === 'movie' ? 200 : 20,
          y: 10 + (i % 4) * 60,
          width: 160,
          height: 42,
        })),
        buttonLinks: [
          {
            id: 'switch',
            type: 'exclusive',
            fromButtonId: 'same',
            toButtonId: 'next',
          },
        ],
      },
    }),
  );
  for (const [i, path] of paths.entries()) await writeFile(path, originals[i]);
  const first = await openFile(paths[0]);
  await first.getByRole('button', { name: 'コード', exact: true }).click();
  const { video, seek } = await pairedSeek(desktop, timeline, until);
  const button = (page, id) =>
    page.locator('[data-code-window-button="' + id + '"]');
  const focus = (page) => focusShortcutWindow(desktop, page, until);
  const active = async (page, id) =>
    expect(button(page, id)).toHaveAttribute(
      'data-code-window-recording',
      'true',
    );
  const inactive = async (page, id) =>
    expect(button(page, id)).not.toHaveAttribute(
      'data-code-window-recording',
      'true',
    );
  const show = async (name, title = 'South') => {
    await focus(first);
    const opening = desktop.waitForEvent('window', { timeout: 15000 });
    await first.getByRole('button', { name }).click();
    const page = await opening;
    await expect(
      page.getByText('追加の記録窓「' + title + '」', { exact: true }),
    ).toBeVisible();
    if (title === 'West' && name === '記録窓を追加') {
      await expect(
        page.getByRole('region', { name: 'Direction share' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'コード', exact: true }).click();
    }
    await expect(button(page, 'same')).toBeVisible();
    return page;
  };
  await desktop.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, paths[1]);
  let second = await show('記録窓を追加');
  const previous = (await disk()).instances;
  const read = async () => (await disk()).instances;
  await seek(1);
  await focus(first);
  await first.keyboard.press('k');
  await active(first, 'same');
  await first.keyboard.press('g');
  await seek(2);
  await focus(second);
  await second.keyboard.press('k');
  await active(second, 'same');
  await active(first, 'same');
  await button(second, 'stamp').click();
  await second.close();
  second = await show('記録窓に戻る（記録中）');
  await active(second, 'same');
  // Open a third saved document with identical button IDs and shortcuts.
  // Releasing its window must not release either of the other two writers.
  await desktop.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, paths[2]);
  let west = await show('記録窓を追加', 'West');
  const mode = (page, name) => page.getByRole('button', { name, exact: true });
  const copy = join(root, 'West-copy.stcw');
  const saved = async () =>
    JSON.parse(await readFile(copy, 'utf8').catch(() => '{}')).layout;
  await mode(west, '編集').click();
  await button(west, 'next').dblclick();
  const title = west
    .getByRole('dialog')
    .getByRole('textbox', { name: 'ボタン名（自由入力）', exact: true });
  await title.fill('Review k');
  await title.press('Space');
  await title.press('g');
  await expect(title).toHaveValue('Review k g');
  await title.press('Escape');
  await mode(west, 'Report').click();
  await mode(west, '割当を編集').click();
  await west.getByRole('textbox', { name: '集計名' }).fill('Reviewed share');
  await desktop.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, copy);
  await mode(west, '別名保存').click();
  await expect
    .poll(async () => (await saved())?.report?.cards[0].title)
    .toBe('Reviewed share');
  await west.getByRole('textbox', { name: '集計名' }).fill('Saved share');
  await mode(west, '保存').click();
  await expect
    .poll(async () => (await saved())?.report?.cards[0].title)
    .toBe('Saved share');
  const stored = await saved();
  assert.deepEqual(
    stored.buttonLinks,
    JSON.parse(originals[2]).layout.buttonLinks,
  );
  assert.deepEqual(
    stored.buttons.map((b) => b.hotkey),
    ['k', 'u', 'g', 't', undefined, undefined],
  );
  assert.equal(stored.buttons[1].name, 'Review k g');
  const source = JSON.parse(originals[2]).layout;
  assert.equal(stored.buttons[2].scriptSource, source.buttons[2].scriptSource);
  for (const key of ['x', 'y', 'width', 'height'])
    assert.equal(stored.buttons[2][key], source.buttons[2][key]);
  await mode(west, 'コード').click();
  await expect(button(west, 'next')).toContainText('Review k g');
  await active(first, 'same');
  await active(second, 'same');
  await seek(2.5);
  await focus(west);
  await west.keyboard.press('k');
  await active(west, 'same');
  await expect(button(west, 'stamp')).toContainText('Idle');
  await expect(button(west, 'swatch')).toHaveCSS('pointer-events', 'none');
  await button(west, 'movie').click();
  await expect(
    (await desktop.firstWindow()).getByRole('button', {
      name: 'レビューを終了',
    }),
  ).toHaveCount(0);
  await button(west, 'side').click();
  await expect(button(west, 'side')).toHaveCSS(
    'background-color',
    'rgb(34, 136, 102)',
  );
  await expect(button(west, 'stamp')).toContainText('West');
  await west.keyboard.press('g');
  await expect(mode(west, '編集')).toBeDisabled();
  await expect(mode(west, 'Report')).toBeDisabled();
  await active(first, 'same');
  await active(second, 'same');
  await west.close();
  west = await show(/記録窓に戻る（記録中）.*West/, 'West');
  await active(west, 'same');
  await seek(3);
  await focus(west);
  await west.keyboard.press('k');
  await inactive(west, 'same');
  await active(first, 'same');
  await active(second, 'same');
  await expect
    .poll(async () => (await read()).length)
    .toBe(previous.length + 1);
  await mode(west, 'Report').click();
  await expect(west.getByRole('button', { name: /1 \/ 1場面/ })).toBeVisible();
  await focus(west);
  await west.keyboard.press('k');
  await west.keyboard.press('g');
  await west.keyboard.press('Space');
  await until(
    () => video.evaluate((v) => !v.paused),
    'Report Space resumes owner',
  );
  await west.keyboard.press('Space');
  await until(
    () => video.evaluate((v) => v.paused),
    'Report Space pauses owner',
  );
  await mode(west, 'コード').click();
  await inactive(west, 'same');
  assert.deepEqual(await saved(), stored);
  await west.close();
  await expect(
    first.getByRole('button', { name: /記録窓に戻る.*West/ }),
  ).toHaveCount(0);
  // A completely separate timeline on a different package can use the
  // same saved document, even with both writers here still active.
  const copied = await read();
  console.log(
    'PASS third writer Edit, Report, Save As, Save, focus, source and owner isolation',
  );
  // Main evaluations and close can otherwise outlive all page timeouts.
  // A stalled action or failure cleanup must fail this synthetic process.
  const started = performance.now();
  let phase = 'copy';
  const mark = (step) => {
    phase = step;
    writeSync(1, `PAIR ${phase} ms=${Math.round(performance.now() - started)}\n`);
  };
  const deadline = setTimeout(() => {
    writeSync(2, `FAIL paired recording stalled at ${phase}\n`);
    const child = desktop.process();
    if (child && child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
    process.exit(1);
  }, 120_000).unref();
  const other = join(root, 'Separate.stpkg');
  await cp(join(root, 'Synthetic.stpkg'), other, { recursive: true });
  const otherRows = async () =>
    JSON.parse(await readFile(join(other, 'timeline.json'), 'utf8')).instances;
  const priorWindows = new Set(desktop.windows());
  mark('dispatch');
  const findNew = (track) =>
    desktop
      .windows()
      .find(
        (page) =>
          !priorWindows.has(page) &&
          page.url().includes('index.html') &&
          page.url().endsWith('#/timeline') === track,
      );
  // During inline open-file dispatch the Main inspector can lose its
  // pending reply ("Promise was collected") even as both windows open.
  // Return a retained receipt first, then dispatch once on Main's next turn.
  // Poll only the observed windows, never repeat a document-open request.
  const receipt = await desktop.evaluateHandle(({ app }, path) => {
    const state = { emitted: false, prevented: false, failed: false };
    setImmediate(() => {
      try {
        state.emitted = app.emit(
          'open-file',
          { preventDefault() { state.prevented = true; } },
          path,
        );
      } catch {
        state.failed = true;
      }
    });
    return state;
  }, other);
  try {
    mark('windows');
    await until(
      () => Boolean(findNew(true) && findNew(false)),
      'other timeline and player',
    );
    mark('receipt');
    assert.deepEqual(await receipt.jsonValue(), {
      emitted: true,
      prevented: true,
      failed: false,
    });
  } finally {
    await receipt.dispose();
  }
  const otherTrack = findNew(true),
    otherMain = findNew(false);
  mark('timeline');
  await otherTrack.getByTestId('timeline-instance-unselected').waitFor();
  mark('media');
  await otherMain.waitForFunction(
    () => document.querySelector('#video_0_html5_api')?.duration > 0,
  );
  const otherVideo = otherMain.locator('#video_0_html5_api');
  mark('focus');
  await focus(otherMain);
  mark('menu');
  const opening = desktop.waitForEvent('window', { timeout: 15000 });
  await desktop.evaluate(({ dialog, Menu }, path) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [path],
    });
    Menu.getApplicationMenu().getMenuItemById('open-code-window-file').click();
  }, paths[0]);
  const third = await opening;
  mark('record');
  await third.getByRole('button', { name: 'コード', exact: true }).click();
  await expect(button(third, 'same')).toBeVisible();
  await seek(3, otherTrack, otherVideo);
  await focus(third);
  await third.keyboard.press('k');
  await active(third, 'same');
  await seek(5, otherTrack, otherVideo);
  await button(third, 'same').click();
  await inactive(third, 'same');
  await expect
    .poll(async () => (await otherRows()).length)
    .toBe(copied.length + 1);
  const isolated = await otherRows();
  assert.deepEqual(isolated.slice(0, -1), copied);
  const own = isolated.at(-1);
  assert.equal(own.actionName, 'Shared play');
  assert.ok(
    Math.abs(own.startTime - 3) < 0.05 && Math.abs(own.endTime - 5) < 0.05,
  );
  assert.deepEqual(await read(), copied);
  await active(first, 'same');
  await active(second, 'same');
  mark('close-panel');
  await third.close();
  mark('close-package');
  const owner = await desktop.browserWindow(otherMain);
  try {
    await Promise.all([
      otherTrack.waitForEvent('close'),
      otherMain.waitForEvent('close'),
      owner.evaluate((w) => w.close()),
    ]);
  } finally {
    await owner.dispose();
  }
  mark('resume');
  await focus(second);
  await seek(4);
  await button(second, 'next').click();
  await active(second, 'next');
  await inactive(second, 'same');
  await active(first, 'same');
  await seek(6);
  await focus(timeline);
  await timeline.keyboard.press('k');
  await inactive(first, 'same');
  await active(second, 'next');
  await seek(8);
  await focus(second);
  await second.keyboard.press('u');
  await inactive(second, 'next');
  await expect
    .poll(async () => (await read()).length)
    .toBe(previous.length + 4);
  const all = await read();
  assert.deepEqual(all.slice(0, previous.length), previous);
  const added = all.slice(-4);
  assert.equal(new Set(added.map((row) => row.id)).size, 4);
  for (const [i, [name, start, end, label]] of [
    ['Shared play', 2.5, 3, 'West'],
    ['Shared play', 2, 4, 'South'],
    ['Shared play', 1, 6, 'North'],
    ['Other play', 4, 8, undefined],
  ].entries()) {
    const row = added[i];
    assert.equal(row.actionName, name);
    assert.ok(
      Math.abs(row.startTime - start) < 0.05 &&
        Math.abs(row.endTime - end) < 0.05,
    );
    assert.deepEqual(
      row.labels ?? [],
      label ? [{ group: 'Direction', name: label }] : [],
    );
  }
  for (const [type, expected] of [
    ['undo', all.slice(0, -1)],
    ['redo', all],
  ]) {
    await timeline.evaluate(
      (type) => window.electronAPI.timelineWindow.sendCommand({ type }),
      type,
    );
    await expect.poll(read).toEqual(expected);
  }
  await button(second, 'same').click();
  await active(second, 'same');
  await second
    .getByRole('button', { name: '記録中のコードをすべて取り消す' })
    .click();
  await inactive(second, 'same');
  await second.close();
  await expect(first.getByRole('button', { name: /記録窓に戻る/ })).toHaveCount(
    0,
  );
  await expect(
    first.getByRole('button', { name: '記録窓を追加' }),
  ).toBeVisible();
  mark('archive');
  const native = await openArchivedFields({
    desktop,
    root,
    name: 'script-fields',
    openFile: async (file) => {
      await focus(first);
      await desktop.evaluate(({ dialog }, path) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [path],
        });
      }, file);
      const opened = desktop.waitForEvent('window', { timeout: 15000 });
      await first.getByRole('button', { name: '記録窓を追加' }).click();
      const page = await opened;
      await expect(page.getByText(/^追加の記録窓「/)).toBeVisible();
      return page;
    },
  });
  await seek(3);
  await focus(native.page);
  await native.page.keyboard.press('c');
  await expect(native.button('c')).toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  await native.button('C').click();
  await seek(6);
  await native.button('c').click();
  await expect.poll(async () => (await read()).length).toBe(all.length + 1);
  const completed = await read();
  assert.deepEqual(completed.slice(0, -1), all);
  assert.equal(completed.at(-1).actionName, 'Away input Lineout');
  assert.deepEqual(completed.at(-1).labels, [
    { group: 'Set Piece', name: 'Away input Throw' },
  ]);
  await native.unchanged();
  await native.page.close();
  await first.close();
  assert.deepEqual(await otherRows(), isolated);
  console.log(
    'PASS paired recording: simultaneous distinct package, synthetic native code/label, unchanged source',
  );
  for (const [i, path] of paths.entries())
    assert.equal(await readFile(path, 'utf8'), originals[i]);
  console.log(
    'PASS paired recording: independent intervals, same keys, close and return, exclusive, cancel, Undo/Redo',
  );
  clearTimeout(deadline);
  return completed;
}

export async function verifyWriterCopy({
  desktop,
  root,
  openFile,
  until,
  timeline,
  disk,
}) {
  const first = await openFile(join(root, 'North.stcw'));
  const click = (page, name) =>
    page.getByRole('button', { name, exact: true }).click();
  await click(first, 'コード');
  const copy = join(root, 'West-copy.stcw');
  const bytes = await readFile(copy, 'utf8');
  await desktop.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, copy);
  const opening = desktop.waitForEvent('window', { timeout: 15000 });
  await click(first, '記録窓を追加');
  const second = await opening;
  const region = second.getByRole('region', { name: 'Saved share' });
  await expect(
    region.getByRole('button', { name: /1 \/ 3場面/ }),
  ).toBeVisible();
  await focusShortcutWindow(desktop, first, until);
  await click(first, 'Report');
  await expect(first.getByText(/対象タイムライン ·/)).toBeVisible();
  await expect(
    region.getByRole('button', { name: /1 \/ 3場面/ }),
  ).toBeVisible();
  for (const report of [first, second]) {
    const movie = report.getByRole('region', { name: 'Recorded plays' });
    await expect(movie).toContainText('3件');
    await review(
      await desktop.firstWindow(),
      movie.getByRole('button', { name: '場面を再生' }),
      3,
      [1, 6],
    );
  }
  await click(first, 'コード');
  await click(second, 'コード');
  for (const page of [first, second]) {
    await focusShortcutWindow(desktop, page, until);
    await expect(page.locator('[data-code-window-button="movie"] output')).toHaveText('3');
    await review(
      await desktop.firstWindow(),
      page.locator('[data-code-window-button="movie"]'),
      3,
      [1, 6],
    );
  }
  console.log(
    'PASS Make Movie on shared and additional Code/Report after cold reopen',
  );
  const label = second.locator('[data-code-window-button="stamp"]');
  await expect(label).toContainText('Idle');
  await focusShortcutWindow(desktop, second, until);
  await second.keyboard.press('t');
  await expect(second.locator('[data-code-window-button="side"]')).toHaveCSS(
    'background-color',
    'rgb(34, 136, 102)',
  );
  await expect(label).toContainText('West');
  await expect(
    second.locator('[data-code-window-button="next"]'),
  ).toContainText('Review k g');
  await expect(first.locator('[data-code-window-button="next"]')).toContainText(
    'Other play',
  );
  const { seek } = await pairedSeek(desktop, timeline, until);
  const read = async () => (await disk()).instances;
  const original = await read();
  await seek(5);
  await focusShortcutWindow(desktop, second, until);
  await second.keyboard.press('k');
  await expect(
    second.locator('[data-code-window-button="same"]'),
  ).toHaveAttribute('data-code-window-recording', 'true');
  await second.keyboard.press('g');
  await seek(7);
  await focusShortcutWindow(desktop, second, until);
  await second.keyboard.press('k');
  await expect
    .poll(async () => (await read()).length)
    .toBe(original.length + 1);
  const recorded = await read();
  assert.deepEqual(recorded.slice(0, -1), original);
  const row = recorded.at(-1);
  assert.equal(row.actionName, 'Shared play');
  assert.ok(
    Math.abs(row.startTime - 5) < 0.05 && Math.abs(row.endTime - 7) < 0.05,
  );
  assert.deepEqual(row.labels, [{ group: 'Direction', name: 'West' }]);
  await timeline.evaluate(() =>
    window.electronAPI.timelineWindow.sendCommand({ type: 'undo' }),
  );
  await expect.poll(read).toEqual(original);
  await second.close();
  await first.close();
  assert.equal(await readFile(copy, 'utf8'), bytes);
  console.log(
    'PASS cold writer copy and concurrent Reports: saved title, 1/3, key, formula label 5..7, Undo, independent layouts',
  );
}
