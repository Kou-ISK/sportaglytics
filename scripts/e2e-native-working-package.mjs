import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { expect } from 'playwright/test';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';

// The hovered timeline instance can also have the memo in its accessible name.
const actionEditor = (page) =>
  page.getByRole('dialog', { name: 'アクション編集', exact: true });
const noteField = (page) =>
  actionEditor(page).getByRole('textbox', { name: 'ノート', exact: true });

export async function verifyNativeWorkingPackage({
  root,
  source,
  timeline,
  movie,
  manifest,
  secondMovie,
  otherTimeline,
  xml,
  rowsOnly = false,
}) {
  const instance = xml ? 'sportscode-1' : otherTimeline
    ? 'st-multi:' + JSON.stringify(['Match.SCTimeline', 'instance'])
    : 'instance';
  const input = path.join(
    root,
    rowsOnly ? 'Rows.scpkg' : xml ? 'Simple.scpkg' : secondMovie ? 'Pair.SCVideo' : 'Single.SCVideo',
  );
  const profile = path.join(
    root,
    rowsOnly ? 'rows-profile' : xml ? 'xml-profile' : secondMovie ? 'pair-profile' : 'single-profile',
  );
  const copies = xml ? [[xml, 'Match.xml'], [movie, 'Video/original.mp4']] : [
    [timeline, 'Match.SCTimeline'],
    [movie, 'Video/Stream0000/original.mp4'],
    [manifest, 'Video/Stream0000/stream.json'],
    [path.join(source, 'Video', 'video.json'), 'Video/video.json'],
  ];
  if (otherTimeline) copies.push([otherTimeline, 'Other.SCTimeline']);
  await fs.mkdir(path.join(input, 'Video', ...(xml ? [] : ['Stream0000'])), { recursive: true });
  for (const [file, relative] of copies)
    await fs.copyFile(file, path.join(input, relative));
  const inputs = copies.map(([, relative]) => relative);
  if (secondMovie) {
    const stream = path.join(input, 'Video', 'Stream0001');
    await fs.mkdir(stream);
    await fs.copyFile(secondMovie, path.join(stream, 'sideline.mp4'));
    await fs.writeFile(
      path.join(stream, 'stream.json'),
      JSON.stringify({
        id: 'sideline',
        name: 'サイド映像',
        isAudioMuted: false,
        segments: [{ fileName: 'sideline.mp4', offset: 0 }],
      }),
    );
    inputs.push(
      'Video/Stream0001/sideline.mp4',
      'Video/Stream0001/stream.json',
    );
  }
  const original = await Promise.all(
    inputs.map((relative) => fs.readFile(path.join(input, relative))),
  );
  const start = () => electron.launch(getElectronLaunchOptions(profile));
  let app = await start();
  try {
    async function openForReview(entry = 'menu') {
      console.log('Opening synthetic', path.extname(input), 'through', entry);
      const main = await app.firstWindow();
      await main.waitForURL(url => url.href !== 'about:blank', { waitUntil: 'domcontentloaded' });
      await main.evaluate(() =>
        localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
      );
      await main.reload();
      await main.getByText('新しいパッケージを作成', { exact: true }).waitFor();
      await app.evaluate(
        ({ dialog }, { inputPath, choice }) => {
          let remaining = choice;
          dialog.showOpenDialog = async (...args) => {
            const options = args.at(-1);
            if (
              remaining &&
              options.title === '読み込むSportscodeタイムラインを選択'
            ) {
              remaining = false;
              return { canceled: false, filePaths: [choice] };
            }
            if (
              options.title !== 'ファイルを開く' &&
              !(
                options.message === '開くファイルまたはフォルダを選択する' &&
                options.properties.includes('openDirectory')
              )
            )
              throw new Error(
                'Direct open asked for another folder or document',
              );
            return { canceled: false, filePaths: [inputPath] };
          };
        },
        {
          inputPath: input,
          choice:
            otherTimeline && entry === 'menu'
              ? path.join(input, 'Other.SCTimeline')
              : null,
        },
      );
      if (entry === 'menu') {
        await app.evaluate(async ({ Menu, BrowserWindow }) => {
          const menu =
            Menu.getApplicationMenu().getMenuItemById('open-document');
          await menu.click(
            menu,
            BrowserWindow.getFocusedWindow() ??
              BrowserWindow.getAllWindows()[0],
          );
        });
      } else if (entry === 'folder') {
        await main
          .getByRole('button', { name: 'パッケージを開く', exact: true })
          .click();
      } else {
        const zone = main.getByRole('status').filter({ hasText: 'ドロップ' });
        await zone.scrollIntoViewIfNeeded();
        const rect = await zone.boundingBox();
        assert.ok(rect);
        const drag = await main.context().newCDPSession(main);
        try {
          for (const type of ['dragEnter', 'dragOver', 'drop'])
            await drag.send('Input.dispatchDragEvent', {
              type,
              x: rect.x + rect.width / 2,
              y: rect.y + rect.height / 2,
              data: { items: [], files: [input], dragOperationsMask: 1 },
            });
        } finally {
          await drag.detach();
        }
      }
      try {
        await main.waitForFunction(
          () => document.querySelector('#video_0 video')?.readyState >= 2,
        );
      } catch (error) {
        console.log(
          'Synthetic package open stage:',
          entry,
          'dialogs:',
          await main.getByRole('dialog').allTextContents(),
          'notices:',
          await main.getByRole('alert').allTextContents(),
        );
        throw error;
      }
      await main.getByRole('button', { name: '再生', exact: true }).click();
      await main.waitForFunction(
        () => document.querySelector('#video_0 video')?.currentTime > 0.3,
      );
      if (secondMovie) {
        await main.waitForFunction(() => {
          const a = document.querySelector('#video_0 video');
          const b = document.querySelector('#video_1 video');
          return (
            a &&
            b &&
            !a.paused &&
            !b.paused &&
            a.currentSrc !== b.currentSrc &&
            b.currentTime > 0.3 &&
            Math.abs(a.currentTime - b.currentTime) < 0.15
          );
        });
      }
      await main.getByRole('button', { name: '一時停止', exact: true }).click();
      const isTimeline = (page) => page.url().endsWith('#/timeline');
      const page =
        app.windows().find(isTimeline) ??
        (await app.waitForEvent('window', {
          predicate: isTimeline,
          timeout: 15000,
        }));
      if (otherTimeline) {
        const selector = main.getByRole('combobox', {
          name: '表示するタイムライン',
        });
        if (entry === 'menu') {
          await page
            .getByRole('button', { name: '別の行 行', exact: true })
            .waitFor();
          await selector.filter({ hasText: 'Other.SCTimeline' }).click();
          await main.getByRole('option', { name: 'Match.SCTimeline' }).click();
        }
        await selector.filter({ hasText: 'Match.SCTimeline' }).waitFor();
      }
      if (rowsOnly) {
        await page.getByRole('button', { name: 'Falcon 守備 行', exact: true }).waitFor();
        return page;
      }
      const item = page.getByTestId('timeline-instance-' + instance);
      await item.waitFor();
      // The second synthetic instance overlaps the latter half of the first.
      const box = await item.boundingBox();
      assert.ok(box);
      await item.click({
        position: { x: Math.max(2, box.width * 0.16), y: box.height / 2 },
      });

      await page.keyboard.press('Enter');
      await actionEditor(page).waitFor();
      return page;
    }
    async function workingTimeline() {
      const userData = await app.evaluate(({ app: desktop }) =>
        desktop.getPath('userData'),
      );
      const store = path.join(userData, 'native-video-packages');
      const files = await fs.readdir(store, { recursive: true });
      const timelines = files.filter(
        (file) => path.basename(file) === 'timeline.json',
      );
      assert.equal(timelines.length, 1);
      return path.join(store, timelines[0]);
    }

    async function assertOriginals() {
      if (xml) {
        const contents = (await fs.readdir(input, { recursive: true })).sort();
        assert.deepEqual(contents, ['Match.xml', 'Video', path.join('Video', 'original.mp4')].sort());
      }
      assert.deepEqual(
        await Promise.all(
          inputs.map((relative) => fs.readFile(path.join(input, relative))),
        ),
        original,
      );
    }

    let page = await openForReview();
    if (rowsOnly) {
      const saved = await workingTimeline();
      const read = async () => JSON.parse(await fs.readFile(saved, 'utf8'));
      const initial = await read();
      assert.deepEqual(initial.instances, []);
      assert.deepEqual(initial.rows.map(row => [row.name, row.color]), [
        ['Falcon 守備', '#0000ff'], ['Coral 攻撃', '#ff8000'], ['空行', '#00ff00'],
      ]);
      const expected = structuredClone(initial.rows);
      expected[1].name = 'New attack';
      const headers = () => page.getByTestId(/^timeline-row-header-/);
      const rowNames = () => headers().evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label')));
      const names = expected.map(row => row.name + ' 行');
      await expect.poll(rowNames).toEqual(initial.rows.map(row => row.name + ' 行'));
      await headers().nth(1).click({ button: 'right' });
      await page.getByRole('menuitem', { name: '行を編集' }).click();
      const editor = page.getByRole('dialog', { name: '行を編集' });
      await editor.getByLabel('行の名前').fill(expected[1].name);
      await editor.getByRole('button', { name: '保存', exact: true }).click();
      await editor.waitFor({ state: 'hidden' });
      await expect.poll(rowNames).toEqual(names);
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+s' : 'Control+s');
      await expect.poll(async () => (await read()).rows).toEqual(expected);
      assert.deepEqual((await read()).instances, []);
      await assertOriginals();
      await app.close();
      app = await start();
      page = await openForReview('menu');
      await expect.poll(rowNames).toEqual(names);
      assert.equal(await workingTimeline(), saved);
      assert.deepEqual((await read()).rows, expected);
      assert.deepEqual((await read()).instances, []);
      await assertOriginals();
      console.log('Rows-only scpkg: Open, rename, preserved order/color, cold Open, unchanged originals');
      return;
    }
    const memo = 'ノート Working copy on a second launch';
    await noteField(page).fill(memo);
    await actionEditor(page).getByRole('button', { name: '保存', exact: true }).click();
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+s' : 'Control+s',
    );
    const saved = await workingTimeline();
    if (secondMovie) {
      const working = path.dirname(saved);
      const config = JSON.parse(
        await fs.readFile(path.join(working, '.metadata/config.json'), 'utf8'),
      );
      assert.deepEqual(
        config.angles.map((a) => [
          a.name,
          a.role,
          a.clips[0].timelineStartSeconds,
        ]),
        [
          ['試合映像', 'primary', 0],
          ['サイド映像', 'secondary', 0],
        ],
      );
      for (const [index, file] of [movie, secondMovie].entries()) {
        const copy = path.resolve(
          working,
          config.angles[index].clips[0].relativePath,
        );
        assert.ok(copy.startsWith(path.join(working, 'videos') + path.sep));
        assert.deepEqual(await fs.readFile(copy), await fs.readFile(file));
      }
    }
    let stored;
    for (let i = 0; i < 100; i++) {
      stored = JSON.parse(await fs.readFile(saved, 'utf8'));
      if (otherTimeline) {
        assert.equal(stored.version, 3);
        assert.equal(stored.timelines.length, 2);
        const alt = stored.timelines.find((t) => t.name === 'Other.SCTimeline')
          .document.instances[0];
        assert.deepEqual(
          [alt.memo, alt.startTime, alt.endTime],
          ['別場面', 0.25, 0.5],
        );
        assert.notEqual(alt.id, instance);
        stored = stored.timelines.find(
          (t) => t.name === stored.active,
        ).document;
      }
      if (stored.instances.find((x) => x.id === instance)?.memo === memo) break;
      await new Promise((ok) => setTimeout(ok, 60));
    }
    const edited = stored.instances.find((x) => x.id === instance);
    assert.equal(edited.memo, memo);
    assert.deepEqual([edited.startTime, edited.endTime], xml ? [4.25, 8.75] : [1.125, 3.625]);
    assert.ok(
      edited.labels.some(
        (label) => label.name === '中央' && label.group === '位置',
      ),
    );
    await page.bringToFront();
    const before = await app.evaluate(async ({ Menu, BrowserWindow }) => {
      const windows = BrowserWindow.getAllWindows();
      const owner = windows.find(
        (w) => !w.webContents.getURL().endsWith('#/timeline'),
      );
      const timeline = windows.find((w) =>
        w.webContents.getURL().endsWith('#/timeline'),
      );
      // Window managers may acknowledge the focus request asynchronously.
      if (!timeline.isFocused()) {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(
            () =>
              reject(
                new Error(
                  'Timeline never received focus before duplicate open',
                ),
              ),
            8000,
          );
          timeline.once('focus', () => {
            clearTimeout(timer);
            resolve();
          });
          timeline.focus();
        });
      }
      if (!timeline.isFocused() || owner.isFocused())
        throw new Error('Duplicate-open foreground precondition');
      const opened = Menu.getApplicationMenu().getMenuItemById('open-document');
      await new Promise((resolve, reject) => {
        const timer = setTimeout(
          () =>
            reject(
              new Error(
                'Reopening the original did not focus its existing movie window',
              ),
            ),
          8000,
        );
        owner.once('focus', () => {
          clearTimeout(timer);
          resolve();
        });
        opened.click(opened, timeline);
      });
      return windows.map((w) => w.id).sort();
    });
    const after = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .map((w) => w.id)
        .sort(),
    );
    assert.deepEqual(
      after,
      before,
      'reopening the same original must focus the same working package',
    );
    await app.close();
    for (const entry of ['folder', 'drop']) {
      app = await start();
      page = await openForReview(entry);
      assert.equal(await noteField(page).inputValue(), memo);
      await actionEditor(page)
        .getByRole('button', { name: 'キャンセル', exact: true })
        .click();
      if (entry === 'folder') await app.close();
    }
    await assertOriginals();
    console.log(
      xml ? 'XML-backed scpkg: open, playback, edit, duplicate focus, cold folder and drop reopen and unchanged originals passed' : otherTimeline
        ? 'Native SCVideo timelines: selected second, switched, saved, cold folder and drop resumed both timelines with unchanged originals'
        : secondMovie
          ? 'Native SCVideo pair: general Open, two playing angles, edit, same-window focus, cold folder and drop reopen and unchanged originals passed'
          : 'Native SCVideo: general Open, playback, edited note, same-window focus, cold folder and drop reopen, exact clip and unchanged originals passed',
    );
  } finally {
    await app.close();
  }
}
