import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron, expect } from 'playwright/test';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { fixtureH264Encoder, primaryModifier } from './e2e-platform.mjs';
import { ffmpegPath } from './media-tool-paths.mjs';

const root = await fs.mkdtemp(join(tmpdir(), 'stg-label-mode-'));
const match = join(root, 'Synthetic.stpkg');
const timelineFile = join(match, 'timeline.json');
const layoutFile = join(root, 'Synthetic.stcw');
const target = { group: 'Outcome', name: 'Won' };
const others = [
  { group: 'Outcome', name: 'Other' },
  { group: 'Decision', name: 'Won' },
];
const row = { id: 'scrum', name: 'Scrum', color: '#5588aa' };
const source = {
  version: 2,
  rows: [row],
  instances: ['first', 'second', 'unselected'].map((id, i) => ({
    id,
    actionName: row.name,
    memo: id,
    startTime: 1 + 3 * i,
    endTime: 3 + 3 * i,
    labels: i === 1 ? others : [...others, target],
  })),
};
const layout = JSON.stringify({
  version: 3,
  layout: {
    id: 'fixture',
    name: 'Synthetic',
    canvasWidth: 400,
    canvasHeight: 250,
    buttons: [
      {
        id: 'outcome-won',
        name: target.group,
        type: 'label',
        labelValue: target.name,
        x: 20,
        y: 20,
        width: 140,
        height: 45,
      },
    ],
  },
});
let desktop;
async function openMatch() {
  desktop = await electron.launch(
    getElectronLaunchOptions(join(root, 'profile')),
  );
  const main = await desktop.firstWindow();
  await main.evaluate(() =>
    localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
  );
  await main.reload();
  await main.getByText('新しいパッケージを作成', { exact: true }).waitFor();
  const opened = desktop.waitForEvent('window', {
    predicate: async (page) => {
      await page.waitForLoadState('domcontentloaded');
      return new URL(page.url()).hash === '#/timeline';
    },
  });
  await desktop.evaluate(
    ({ app }, path) => app.emit('open-file', { preventDefault() {} }, path),
    match,
  );
  const timeline = await opened;
  await timeline.getByTestId('timeline-instance-unselected').waitFor();
  return timeline;
}
const disk = async () => JSON.parse(await fs.readFile(timelineFile, 'utf8'));
try {
  await fs.mkdir(join(match, 'videos'), { recursive: true });
  await fs.mkdir(join(match, '.metadata'));
  const relativePath = 'videos/test.mp4';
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
    join(match, relativePath),
  ]);
  await fs.writeFile(
    join(match, '.metadata/config.json'),
    JSON.stringify({
      tightViewPath: relativePath,
      primaryAngleId: 'angle',
      angles: [
        {
          id: 'angle',
          name: 'Synthetic',
          sourceKind: 'local',
          relativePath,
          clips: [
            {
              id: 'clip',
              sourceKind: 'local',
              relativePath,
              gapBeforeSeconds: 0,
              timelineStartSeconds: 0,
              durationSeconds: 12,
            },
          ],
        },
      ],
    }),
  );
  await fs.writeFile(timelineFile, JSON.stringify(source));
  await fs.writeFile(layoutFile, layout);
  const timeline = await openMatch();
  const opened = desktop.waitForEvent('window');
  await desktop.evaluate(({ dialog, Menu }, path) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [path],
    });
    Menu.getApplicationMenu().getMenuItemById('open-code-window-file').click();
  }, layoutFile);
  const code = await opened;
  await code.getByRole('button', { name: 'ラベル', exact: true }).click();
  const button = code.locator('[data-code-window-button="outcome-won"]');
  const modified = { modifiers: ['Shift', 'Alt'] };
  await button.click(modified); // No scene selected.
  await code
    .getByText('タイムラインのアクションを選択してください', { exact: true })
    .waitFor();
  assert.deepEqual(await disk(), source);
  const first = timeline.getByTestId('timeline-instance-first');
  const second = timeline.getByTestId('timeline-instance-second');
  await first.click();
  await second.click({ modifiers: [primaryModifier] });
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  const added = structuredClone(source);
  added.instances[1].labels = [...others, target];
  await button.click();
  await button.click();
  await expect.poll(disk).toEqual(added);

  const finalDocument = structuredClone(added);
  if (process.platform === 'darwin') {
    finalDocument.instances[0].labels = others;
    finalDocument.instances[1].labels = others;
  }
  await button.click(modified);
  await expect.poll(disk).toEqual(finalDocument);
  await button.click(modified); // Removing an absent label or repeating an ordinary add.
  await code.close();
  await desktop.close();
  desktop = undefined;

  const cold = await openMatch();
  for (const scene of finalDocument.instances) {
    const bar = cold.getByTestId('timeline-instance-' + scene.id);
    const label = await bar.getAttribute('aria-label');
    assert.ok(
      label.endsWith(' ' + scene.labels.map(({ name }) => name).join(', ')),
      label,
    );
  }
  assert.deepEqual(await disk(), finalDocument);
  assert.equal(await fs.readFile(layoutFile, 'utf8'), layout);
  console.log(
    process.platform === 'darwin'
      ? 'Mac Shift+Option label click removed only matching selected labels; disk and cold render verified'
      : 'Non-Mac modified click retained ordinary add; disk and cold render verified',
  );
} finally {
  await desktop?.close();
  await fs.rm(root, { recursive: true, force: true });
}
