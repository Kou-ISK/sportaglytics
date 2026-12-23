import { expect } from 'playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { fixtureH264Encoder } from './e2e-platform.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';
const work = await fs.mkdtemp(path.join(os.tmpdir(), 'sportaglytics-ux-'));
const packagePath = path.join(work, 'Synthetic-review.stpkg');
const profile = path.join(work, 'profile');
await fs.mkdir(path.join(packagePath, '.metadata'), { recursive: true });
await fs.mkdir(path.join(packagePath, 'videos'));
execFileSync(ffmpegPath, [
  '-hide_banner',
  '-loglevel',
  'error',
  '-f',
  'lavfi',
  '-i',
  'testsrc2=size=320x180:rate=24:duration=12',
  '-threads',
  '2',
  '-c:v',
  fixtureH264Encoder,
  '-pix_fmt',
  'yuv420p',
  '-y',
  path.join(packagePath, 'videos/synthetic.mp4'),
]);

const document = {
  version: 2,
  rows: [{ id: 'row', name: 'Attack', color: '#bb5533' }],
  instances: [
    {
      id: '0',
      actionName: 'Attack',
      startTime: 5,
      endTime: 10,
      memo: 'Original',
      labels: [{ group: 'Other', name: 'Choice A' }],
      color: '#bb5533',
    },
  ],
};
await fs.writeFile(
  path.join(packagePath, 'timeline.json'),
  JSON.stringify(document),
);
await fs.writeFile(
  path.join(packagePath, '.metadata/config.json'),
  JSON.stringify({
    team1Name: 'Red',
    team2Name: 'Blue',
    primaryAngleId: 'angle-1',
    angles: [
      {
        id: 'angle-1',
        name: 'Synthetic camera',
        sourceKind: 'local',
        relativePath: 'videos/synthetic.mp4',
        clips: [
          {
            id: 'clip-1',
            sourceKind: 'local',
            relativePath: 'videos/synthetic.mp4',
            gapBeforeSeconds: 0,
            timelineStartSeconds: 0,
            durationSeconds: 12,
          },
        ],
      },
    ],
  }),
);
let app;
const stopApp = async () => {
  // Only this harness's isolated process is destroyed; discard the synthetic session.
  await app
    ?.evaluate(({ BrowserWindow }) => {
      for (const window of BrowserWindow.getAllWindows()) window.destroy();
    })
    .catch(() => {});
  await app?.close().catch(() => {});
};
try {
  app = await electron.launch(getElectronLaunchOptions(profile));
  let main = await app.firstWindow();
  await main.evaluate(() =>
    localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
  );
  await main.reload();
  await main
    .getByRole('button', { name: 'パッケージを開く', exact: true })
    .waitFor();
  const other = path.join(work, 'Other.stpkg');
  await fs.cp(packagePath, other, { recursive: true });
  async function open(file) {
    const before = new Set(app.windows());
    await app.evaluate(
      ({ app: native }, file) =>
        native.emit('open-file', { preventDefault() {} }, file),
      file,
    );
    const find = () =>
      app
        .windows()
        .find((p) => !before.has(p) && p.url().endsWith('#/timeline'));
    await expect.poll(() => !!find()).toBe(true);
    const timeline = find();
    await timeline.getByTestId('timeline-instance-0').waitFor();
    return timeline;
  }
  const timeline = await open(packagePath);
  const video = (page) => page.locator('#video_0 video');
  await video(main).waitFor();
  const before = new Set(app.windows());
  await open(other);
  const second = app
    .windows()
    .find(
      (p) =>
        !before.has(p) &&
        !p.url().endsWith('#/timeline') &&
        p.url().split('#')[1] === main.url().split('#')[1],
    );
  if (!second)
    throw Error(
      'No second player: ' + app.windows().map((p) => p.url().split('#')[1]),
    );
  await video(second).waitFor();
  const idle = async (page) =>
    assert.deepEqual(
      await video(page).evaluate((v) => [v.paused, v.currentTime]),
      [true, 0],
    );
  const read = async (folder) =>
    JSON.parse(await fs.readFile(path.join(folder, 'timeline.json'), 'utf8'))
      .instances;
  const clip = timeline.getByTestId('timeline-instance-0');
  const dlg = timeline.getByRole('dialog');
  const input = dlg.getByRole('textbox', { name: 'ラベル', exact: true });
  const group = dlg.getByRole('combobox');
  await (
    await app.browserWindow(timeline)
  ).evaluate((w) => {
    w.show();
    w.focus();
  });
  await timeline.waitForFunction(() => document.hasFocus());
  await clip.click();
  await clip.press('Enter');
  await input.fill('Draft');
  await input.press('Enter');
  await expect(input).toBeFocused();
  await group.fill('Phase');
  await input.fill('Choice');
  await input.press('Space');
  await input.press('A');
  await expect(input).toHaveValue('Choice A');
  for (const init of [{ isComposing: true }, { keyCode: 229 }]) {
    await input.dispatchEvent('keydown', {
      key: 'Enter',
      code: 'Enter',
      ...init,
    });
    await expect(input).toBeFocused();
  }
  await input.press('Shift+Enter');
  await expect(input).toBeFocused();
  await idle(main);
  await dlg.getByRole('button', { name: 'キャンセル' }).click();
  await dlg.waitFor({ state: 'hidden' });
  assert.deepEqual(
    (await read(packagePath))[0].labels,
    document.instances[0].labels,
  );
  await clip.press('Enter');
  await group.fill('Phase');
  await input.fill('Choice A');
  await input.press('Enter');
  await dlg.waitFor({ state: 'hidden' });
  await expect
    .poll(async () => (await read(packagePath))[0].labels)
    .toEqual([
      ...document.instances[0].labels,
      { group: 'Phase', name: 'Choice A' },
    ]);
  await clip.press('Enter');
  await group.fill('Phase');
  await input.fill('Choice A');
  await input.press('Enter');
  await dlg.waitFor({ state: 'hidden' });
  await idle(main);
  await timeline.keyboard.press('Space');
  await main
    .getByText('映像レビュー 1 / 1', { exact: true })
    .waitFor({ timeout: 5000 });
  await expect
    .poll(() =>
      video(main).evaluate(
        (v) => !v.paused && v.currentTime > 5 && v.currentTime < 10,
      ),
    )
    .toBe(true);
  await expect
    .poll(async () => (await read(packagePath))[0].labels)
    .toEqual([
      ...document.instances[0].labels,
      { group: 'Phase', name: 'Choice A' },
    ]);
  await idle(second);
  assert.deepEqual((await read(other))[0].labels, document.instances[0].labels);
  console.log(
    'Timeline Return: cancellation, composition guards, unique group/value, selected 5–10s clip and separate package passed',
  );
} finally {
  await stopApp();
  await fs.rm(work, { recursive: true, force: true });
}
