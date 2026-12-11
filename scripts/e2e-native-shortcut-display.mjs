import { workingDocument } from './e2e-native-working-path.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';
import { fixtureH264Encoder } from './e2e-platform.mjs';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'synthetic-native-keys-'));
const source = path.join(root, 'Bindings.CWcode2SC');
let saved;
const local = path.join(root, 'Local.stcw');
const pkg = path.join(root, 'Example.stpkg');
const timelinePath = path.join(pkg, 'timeline.json');
const readTimeline = async () =>
  JSON.parse(await fs.readFile(timelinePath, 'utf8'));
let app;
async function openWindow(file) {
  app = await electron.launch(
    getElectronLaunchOptions(path.join(root, 'profile'), [pkg]),
  );
  const main =
    app.windows().find((p) => !p.url().includes('#/timeline')) ??
    (await app.firstWindow());
  await main.waitForFunction(
    () => document.querySelector('#video_0 video')?.readyState >= 2,
  );
  await app.evaluate(
    ({ dialog }, paths) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [paths.file],
      });
      dialog.showMessageBox = async () => ({ response: 1 });
      dialog.showSaveDialog = async () => ({
        canceled: false,
        filePath: paths.saved,
      });
    },
    { file, saved },
  );
  const opened = app.waitForEvent('window', {
    predicate: async (p) => {
      await p.waitForLoadState('domcontentloaded');
      return p.url().includes('#/coding-panel');
    },
    timeout: 15000,
  });
  await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu().getMenuItemById('open-code-window-file').click(),
  );
  return { main, code: await opened };
}
async function inspectDisplay(page) {
  const badges = page.locator('[data-code-window-shortcut="source"]');
  await badges.first().waitFor();
  assert.deepEqual(await badges.allTextContents(), ['Shift+C']);
  assert.equal(
    await badges.first().evaluate((el) => {
      const box = el.getBoundingClientRect();
      return document
        .elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
        ?.closest('[data-code-window-button]')
        ?.getAttribute('data-code-window-button');
    }),
    'native-ref-3',
    'the visible badge belongs to the topmost button at its position',
  );
  assert.equal(
    await badges.first().evaluate((el) => getComputedStyle(el).fontSize),
    '17.5px',
  );
  assert.equal(
    await page
      .locator(
        '[data-code-window-button="native-ref-4"] [data-code-window-shortcut]',
      )
      .count(),
    0,
  );
}
async function stop() {
  if (!app) return;
  await app.close();
  app = undefined;
}
try {
  const raw = Buffer.from(
    await fs.readFile(
      new URL(
        '../electron/src/testing/native-shortcuts.synthetic.b64',
        import.meta.url,
      ),
      'utf8',
    ),
    'base64',
  );
  await fs.writeFile(source, raw);
  await fs.mkdir(path.join(pkg, '.metadata'), { recursive: true });
  await fs.mkdir(path.join(pkg, 'videos'));
  const rel = 'videos/test.mp4';
  execFileSync(ffmpegPath, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=blue:s=320x180:d=10',
    '-c:v',
    fixtureH264Encoder,
    '-pix_fmt',
    'yuv420p',
    path.join(pkg, rel),
  ]);
  await fs.writeFile(
    path.join(pkg, '.metadata/config.json'),
    JSON.stringify({
      packageFormatVersion: 1,
      tightViewPath: rel,
      primaryAngleId: 'a',
      angles: [
        {
          id: 'a',
          name: 'A',
          sourceKind: 'local',
          relativePath: rel,
          clips: [
            {
              id: 'movie',
              sourceKind: 'local',
              relativePath: rel,
              gapBeforeSeconds: 0,
              timelineStartSeconds: 0,
              durationSeconds: 10,
            },
          ],
        },
      ],
    }),
  );
  const initial = {
    version: 2,
    rows: [{ id: 'r', name: 'Lineout', color: '#111111' }],
    instances: [1, 2].map((i) => ({
      id: 'scene-' + i,
      actionName: 'Lineout',
      startTime: i,
      endTime: i + 0.75,
      memo: '',
      labels: [],
    })),
  };
  await fs.writeFile(timelinePath, JSON.stringify(initial));
  let view = await openWindow(source);
  saved = await workingDocument(app, source);
  await inspectDisplay(view.code);
  await stop();
  view = await openWindow(source);
  await inspectDisplay(view.code);
  await view.code.getByRole('button', { name: 'コード', exact: true }).click();
  await view.code.keyboard.press('c');
  await view.code.keyboard.press('Shift+C');
  await stop();
  assert.deepEqual((await readTimeline()).instances, initial.instances);
  const document = JSON.parse(await fs.readFile(saved, 'utf8'));
  const [shown, hidden, empty] = document.layout.buttons;
  assert.equal(shown.nativeOrigin.shortcut.modifierFlags, 131072);
  assert.equal(hidden.nativeOrigin.shortcut.modifierFlags, 0);
  assert.equal(hidden.nativeOrigin.appearance.showHotkey, false);
  assert.equal(empty.nativeOrigin.appearance.showHotkey, true);
  assert.equal(empty.nativeOrigin.shortcut, undefined);
  const localButtons = [
    { id: 'local-code', type: 'action', name: 'Local action', hotkey: 'K' },
    {
      id: 'local-label',
      type: 'label',
      name: 'Outcome',
      labelValue: 'Won',
      hotkey: 'J',
    },
  ];
  document.layout.canvasHeight = 240;
  document.layout.buttons.push(
    ...localButtons.map((b, i) => ({
      ...b,
      x: 5,
      y: 140 + 40 * i,
      width: 125,
      height: 32,
    })),
  );
  await fs.writeFile(local, JSON.stringify(document));
  view = await openWindow(local);
  const timeline = app.windows().find((p) => p.url().includes('#/timeline'));
  const code = view.code;
  await code.getByRole('button', { name: 'コード', exact: true }).click();
  const action = code.locator('[data-code-window-button="local-code"]');
  await action.waitFor();
  // Editor-focus and IME composition are separate routes into the real keyboard listener.
  await code.evaluate(() => {
    const input = document.createElement('input');
    input.id = 'synthetic-text-input';
    document.body.append(input);
    input.focus();
  });
  await code.keyboard.press('k');
  await code.keyboard.press('Space');
  assert.equal(await action.locator('svg').count(), 0);
  assert.equal(
    await view.main.evaluate(
      () => document.querySelector('#video_0 video').paused,
    ),
    true,
  );
  await code.evaluate(() => {
    document.querySelector('#synthetic-text-input').remove();
    for (const key of ['k', ' ']) {
      for (const type of ['keydown', 'keyup'])
        document.body.dispatchEvent(
          new KeyboardEvent(type, {
            key,
            code: key === ' ' ? 'Space' : 'KeyK',
            bubbles: true,
            cancelable: true,
            isComposing: true,
          }),
        );
    }
  });
  await delay(350);
  assert.equal(await action.locator('svg').count(), 0);
  assert.equal(
    await view.main.evaluate(
      () => document.querySelector('#video_0 video').paused,
    ),
    true,
  );
  // In ordinary code mode a recording action starts and stops a new instance.
  await code.keyboard.press('k');
  await action.locator('svg').waitFor();
  await timeline.keyboard.press('Space');
  await view.main.waitForFunction(
    () => document.querySelector('#video_0 video').currentTime > 0.5,
  );
  await timeline.keyboard.press('Space');
  await action.click();
  await action.locator('svg').waitFor({ state: 'detached' });
  await timeline.getByTestId('timeline-instance-scene-1').click();
  await code.getByRole('button', { name: 'ラベル', exact: true }).click();
  await code.locator('[data-code-window-button="local-label"]').click();
  for (let i = 0; i < 50; i++) {
    const t = await readTimeline();
    if (
      t.instances
        .find((x) => x.id === 'scene-1')
        ?.labels?.some((l) => l.group === 'Outcome' && l.name === 'Won')
    )
      break;
    await delay(100);
  }
  await stop();
  const result = await readTimeline();
  assert.equal(result.instances.length, 3);
  assert.equal(
    result.instances.filter((x) => x.actionName === 'Local action').length,
    1,
  );
  assert.deepEqual(result.instances.find((x) => x.id === 'scene-1').labels, [
    { group: 'Outcome', name: 'Won' },
  ]);
  assert.equal(
    result.instances.find((x) => x.id === 'scene-2').labels?.length ?? 0,
    0,
  );
  assert.deepEqual(await fs.readFile(source), raw);
  console.log(
    'Native shortcut display, cold reopen, focused/IME input, code recording and selected-instance label mode passed.',
  );
} finally {
  await stop().catch(() => {});
  await fs.rm(root, { recursive: true, force: true });
}
