import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fixtureH264Encoder } from './e2e-platform.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';
import { join } from 'node:path';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { expect } from 'playwright/test';
import assert from 'node:assert/strict';
import { openArchivedFields } from './e2e-native-recording-fields.mjs';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

// Exercise a fresh interval with no prior labels. A replay of the same
// label on an already tagged instance would hide an erroneous write.
const root = await fs.mkdtemp(join(tmpdir(), 'cw-reference-'));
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
  await mainPage.evaluate(() =>
    localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
  );
  await mainPage.reload();
  await mainPage
    .getByText('新しいパッケージを作成', { exact: true })
    .waitFor({ timeout: 15000 });

  const match = join(root, 'Synthetic.stpkg');
  const rel = 'videos/sources/angle-1/01-video.mp4';
  await fs.mkdir(join(match, 'videos/sources/angle-1'), { recursive: true });
  await fs.mkdir(join(match, '.metadata'));
  execFileSync(ffmpegPath, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=blue:s=320x180:d=12',
    '-c:v',
    fixtureH264Encoder,
    '-pix_fmt',
    'yuv420p',
    join(match, rel),
  ]);
  await fs.writeFile(
    join(match, '.metadata', 'config.json'),
    JSON.stringify({
      ...(process.argv.includes('--without-team-metadata')
        ? {}
        : { team1Name: 'Home', team2Name: 'Away' }),
      tightViewPath: rel,
      primaryAngleId: 'angle-1',
      angles: [
        {
          id: 'angle-1',
          name: 'Main',
          sourceKind: 'local',
          relativePath: rel,
          clips: [
            {
              id: 'c',
              sourceKind: 'local',
              relativePath: rel,
              gapBeforeSeconds: 0,
              timelineStartSeconds: 0,
              durationSeconds: 12,
            },
          ],
        },
      ],
    }),
  );
  const timelineFile = join(match, 'timeline.json');
  await fs.writeFile(
    timelineFile,
    JSON.stringify({ version: 2, rows: [], instances: [] }),
  );
  const waitTimeline = desktop.waitForEvent('window', {
    predicate: async (p) => {
      await p.waitForLoadState('domcontentloaded');
      return new URL(p.url()).hash === '#/timeline';
    },
    timeout: 30000,
  });
  await desktop.evaluate(
    ({ BrowserWindow }, path) =>
      BrowserWindow.getAllWindows()[0].webContents.send(
        'open-package-directory',
        path,
      ),
    match,
  );
  const timeline = await waitTimeline;
  await mainPage.waitForFunction(
    () => {
      const v = document.querySelector('#video_0_html5_api');
      return v instanceof HTMLVideoElement && v.duration > 0;
    },
    undefined,
    { timeout: 30000 },
  );

  const video = mainPage.locator('#video_0_html5_api');
  const seek = async (time) => {
    assert.equal(await video.evaluate((v) => v.paused), true);
    await timeline.evaluate(
      (time) =>
        window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time }),
      time,
    );
    await until(
      async () =>
        video.evaluate(
          (v, t) => !v.seeking && Math.abs(v.currentTime - t) < 0.03,
          time,
        ),
      'paused recording frame ' + time,
    );
  };

  const focus = (page) => focusShortcutWindow(desktop, page, until);
  const open = async (name, fixture, action) =>
    openArchivedFields({
      desktop,
      root: await fs.mkdtemp(join(root, 'input-')),
      name,
      fixture,
      openFile: async (filePath) => {
        await desktop.evaluate(({ dialog }, filePath) => {
          dialog.showOpenDialog = async () => ({
            canceled: false,
            filePaths: [filePath],
          });
          dialog.showMessageBox = async () => ({ response: 1 });
        }, filePath);
        const opened = desktop.waitForEvent('window', { timeout: 15000 });
        if (action) {
          await focus(controls.page);
          await controls.page
            .getByRole('button', { name: action, exact: true })
            .click();
        } else
          await desktop.evaluate(({ Menu }) =>
            Menu.getApplicationMenu()
              .getMenuItemById('open-code-window-file')
              .click(),
          );
        const page = await opened;
        if (!action)
          await page
            .getByRole('button', { name: 'コード', exact: true })
            .click();
        return page;
      },
    });
  const controls = await open('Play', 'Play');
  await expect(controls.button('u')).toBeVisible();
  const reader = await open('Joint', 'Joint', '連動ラベルを開く');
  const inactive = await open('Assist', 'Play', '記録窓を追加');
  const live = await open('Assist', 'Play', '記録窓を追加');
  const picker = controls.page.getByRole('combobox', {
    name: '参照先「Assist」',
  });
  const select = async (entry) => {
    const badge = await entry.page
      .getByTitle('同名の記録窓を区別するための一時番号')
      .textContent();
    const id = badge.split(' ').pop();
    assert.match(id, /^[a-f0-9]{8}$/);
    await focus(controls.page);
    await picker.selectOption(
      await picker
        .locator('option')
        .filter({ hasText: id })
        .getAttribute('value'),
    );
  };
  const press = async (window, key) => {
    await focus(window.page);
    await window.page.keyboard.press(key);
  };
  const partner = reader.button('r').locator('output');
  const title = reader.button('j').locator('[data-code-window-title]');
  await expect(live.button('u')).toBeVisible();
  await expect(picker).toHaveValue('');
  await expect(partner).toHaveCount(0);
  await select(live);
  await expect(partner).toHaveText('0');
  await seek(2);
  await press(controls, 'u');
  await press(live, 'u');
  await expect(partner).toHaveText('1');
  await expect(title).toHaveText('Both Fast phase');
  await select(inactive);
  await expect(partner).toHaveText('0');
  await inactive.page.close();
  await expect(picker).toHaveValue('');
  await expect(partner).toHaveCount(0);
  await expect(title).toHaveText('');
  const finish = async (t, count) => {
    await seek(t);
    await press(controls, 'u');
    const read = async () =>
      JSON.parse(await fs.readFile(timelineFile, 'utf8')).instances;
    await until(
      async () => (await read()).length === count,
      'committed Drive interval',
    );
    const list = await read();
    return list
      .sort((a, b) => a.startTime - b.startTime)
      .map((c) => [
        c.actionName,
        c.labels?.map((l) => [l.group, l.name]) ?? [],
      ]);
  };
  await press(reader, 'j');
  assert.deepEqual(await finish(3, 1), [['Drive', []]]);
  await seek(5);
  await press(controls, 'u');
  await select(live);
  await expect(title).toHaveText('Both Fast phase');
  await press(reader, 'j');
  await live.page
    .getByRole('button', { name: '記録中のコードをすべて取り消す' })
    .click();
  await expect(partner).toHaveText('0');
  assert.deepEqual(await finish(6, 2), [
    ['Drive', []],
    ['Drive', [['Timeout', 'Both Fast phase']]],
  ]);
  const count = reader.button('c').locator('output');
  const grouped = reader.button('z');
  await expect(count).toHaveCount(0);
  await expect(grouped.locator('output')).toHaveCount(0);
  await seek(7);
  await press(controls, 'u');
  await expect(count).toHaveText('0');
  await expect(count).toHaveCSS('color', 'rgb(255, 0, 0)');
  await expect(grouped.locator('output')).toHaveText('Single');
  await grouped.click();
  assert.deepEqual((await finish(8, 3))[2], ['Drive', [['Drive', 'Solo']]]);
  await expect(count).toHaveCount(0);
  await seek(9);
  await press(controls, 'u');
  await expect(count).toHaveText('0');
  await press(live, 'u');
  await expect(count).toHaveCSS('color', 'rgb(0, 255, 0)');
  await expect(count).toHaveText('2');
  await expect(grouped.locator('output')).toHaveText('Joint');
  // A later group choice could overwrite an erroneous label from the
  // read-only counter. Commit that negative control in its own interval.
  await press(reader, 'c');
  assert.deepEqual((await finish(9.75, 4))[3], ['Drive', []]);
  await expect(count).toHaveCount(0);
  await seek(10);
  await press(controls, 'u');
  await expect(grouped.locator('output')).toHaveText('Joint');
  await press(reader, 'z');
  const final = await finish(11, 5);
  assert.deepEqual(final[4], ['Drive', [['Drive', 'Pair']]]);
  await expect(count).toHaveCount(0);
  await expect(grouped.locator('output')).toHaveCount(0);
  await live.page
    .getByRole('button', { name: '記録中のコードをすべて取り消す' })
    .click();
  console.log(
    'PASS conditional counters, complementary output colors, EXIT and linked group by click and key',
  );
  for (const f of [controls, reader, inactive, live]) await f.unchanged();
  console.log(
    'PASS retired writer first interval 0 labels, same key after explicit selection 1 label, four originals intact',
  );
} finally {
  await desktop?.close();
  await fs.rm(root, { recursive: true, force: true });
}
