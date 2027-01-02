import { closeScenarioDesktop } from './macos/signed-process-boundary.mjs';
import { mediaExit, mediaFailure, mediaStep, withinStep } from './e2e-media-progress.mjs';
import { authorMixed, resumeMixed } from './e2e-mixed-authoring.mjs';
import { generateVideoInput } from './macos/release-video-input.mjs';
import { authoredScripts, linkEditing, orderedLabels } from './e2e-link-editing.mjs';
import { phaseEvents } from './e2e-phase-events.mjs';
import { recordOffscreen, reopenOffscreen } from './e2e-recording-destination.mjs';
import { pairedRecording,verifyWriterCopy } from './e2e-paired-recording.mjs';
import { checkToggle, checkSwitchPair } from "./e2e-action-toggle.mjs";
import { verifyInstanceCounts } from './e2e-native-instance-counts.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron, expect } from 'playwright/test';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { fixtureH264Encoder, primaryModifier } from './e2e-platform.mjs';
import { verifyGroupedFind } from './e2e-grouped-find.mjs';
import { openArchivedFields } from './e2e-native-recording-fields.mjs';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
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
  rows: [row, { ...row, id: 'carry', name: 'Carry' }, { ...row, id: 'ignore', name: 'Building' }],
  instances: ['first', 'second', 'unselected'].map((id, i) => ({
    id,
    actionName: row.name,
    memo: id,
    startTime: 1 + 3 * i,
    endTime: 3 + 3 * i,
    labels: i === 1 ? others : [...others, target],
  })),
};
for (const [id, startTime, actionName] of [
  ['middle', 5.5, 'Carry'], ['other', 6, 'Building'], ['last', 10, 'Carry'],
]) source.instances.push({ id, actionName, memo: id, startTime, endTime: startTime + 1, labels: [...others, { group: 'Check', name: 'Pass' }] });
source.instances.find(x=>x.id==='middle').labels.push({group:'East',name:'50'},{group:'North',name:'34'});
source.instances.sort((a, b) => a.startTime - b.startTime);

const layout = JSON.stringify({
  version: 3,
  layout: {
    id: 'fixture',
    name: 'Synthetic',
    canvasWidth: 400,
    canvasHeight: 250,
    buttons: [
      {
        id: 'shift-row', type: 'action', name: 'Ambiguous row',
        hotkey: 'Shift+9', x: 20, y: 90, width: 140, height: 45,
      },
      {
        id: 'shift-label', type: 'label', name: 'Outcome', labelValue: 'Unwanted',
        hotkey: 'Shift+(', x: 20, y: 160, width: 140, height: 45,
      },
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
async function stopMatch() {
  if (!desktop) return;
  const current = desktop;
  desktop = undefined;
  mediaStep('close');
  await closeScenarioDesktop(current, mediaExit);
}

async function openMatch() {
  mediaStep('launch');
  desktop = await electron.launch(
    getElectronLaunchOptions(join(root, 'profile')),
  );
  desktop.context().setDefaultTimeout(30000);
  const main = await desktop.firstWindow({timeout: 30000});
  mediaStep('document');
  await withinStep(() => main.evaluate(() =>
    localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
  ));
  await main.reload();
  await main.getByText('新しいパッケージを作成', { exact: true }).waitFor();
  const opened = desktop.waitForEvent('window', {
    timeout: 30000,
    predicate: async (page) => {
      await page.waitForLoadState('domcontentloaded');
      return new URL(page.url()).hash === '#/timeline';
    },
  });
  const [timeline] = await Promise.all([
    opened,
    withinStep(() => desktop.evaluate(
      ({ app }, path) => app.emit('open-file', { preventDefault() {} }, path),
      match,
    )),
  ]);
  mediaStep('timeline');
  await timeline.getByTestId('timeline-instance-unselected').waitFor();
  return timeline;
}
const disk = async () => JSON.parse(await fs.readFile(timelineFile, 'utf8'));
try {
  await fs.mkdir(join(match, 'videos'), { recursive: true });
  await fs.mkdir(join(match, '.metadata'));
  const relativePath = 'videos/test.mp4';
  generateVideoInput(ffmpegPath, [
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
  const opened = desktop.waitForEvent('window', { timeout: 30000 });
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
  const until = (check, message) => expect.poll(check, { message, timeout: 10000 }).toBe(true);
  let main = await desktop.firstWindow();
  // A Code shortcut is not executable in Label mode, but cannot be
  // silently reassigned to the Label when moving to another window.
  for (const surface of [code, main, timeline]) {
    await focusShortcutWindow(desktop, surface, until);
    await surface.evaluate(() => {
      window.addEventListener('keydown', e => {
        if (e.code === 'Digit9') document.body.dataset.observedDigit = e.key;
      }, { capture: true });
    });
    await surface.keyboard.press('Shift+Digit9');
    assert.equal(await surface.evaluate(() => document.body.dataset.observedDigit), '(');
  }
  await focusShortcutWindow(desktop, code, until);
  const added = structuredClone(source);
  added.instances[1].labels = [...others, target];
  await button.click();
  await button.click();
  await expect.poll(disk).toEqual(added);
  console.log('PASS Label mode: shifted digit conflict in three focused windows left only the clicked label');

  const finalDocument = structuredClone(added);
  if (process.platform === 'darwin') {
    finalDocument.instances[0].labels = others;
    finalDocument.instances[1].labels = others;
  }
  await button.click(modified);
  await expect.poll(disk).toEqual(finalDocument);
  await button.click(modified); // Removing an absent label or repeating an ordinary add.
  await code.close();

  // Reopen a native archive via the real menu. Keep the same working package
  // so the subsequent cold check also covers the earlier manual edits.
  const openFile = async (source) => {
    await focusShortcutWindow(desktop, main, until);
    const opened = desktop.waitForEvent('window', { timeout: 15000 });
    await desktop.evaluate(({ dialog, Menu }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] });
      dialog.showSaveDialog = async () => ({ canceled: true });
      Menu.getApplicationMenu().getMenuItemById('open-code-window-file').click();
    }, source);
    const page = await opened;
    await page.getByRole('button', { name: 'ラベル', exact: true }).click();
    return page;
  };
  const native = await openArchivedFields({ desktop, root, openFile, name: 'comparison-state' });
  const panel = native.page;
  const status = panel.getByRole('status', { name: 'ラベル対象の場面' });
  const video = main.locator('#video_0_html5_api');
  const at = time => until(() => video.evaluate((v, t) =>
    v.paused && !v.seeking && Math.abs(v.currentTime - t) < 0.04, time), 'paused video at ' + time);
  await expect(native.button('g')).toBeVisible();
  await timeline.evaluate(() =>
    window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time: 3.25 }));
  await at(3.25);
  await focusShortcutWindow(desktop, timeline, until);
  await timeline.getByTestId('timeline-row-header-scrum').click();
  await expect(status).toHaveText('0/3');
  await timeline.getByTestId('timeline-row-header-carry').click({ modifiers: [primaryModifier] });
  await expect(status).toHaveText('0/5');
  const selected = async (id, position) => {
    await expect(status).toHaveText(position + '/5');
    await expect(timeline.locator('[data-timeline-item-id][aria-pressed="true"]'))
      .toHaveAttribute('data-timeline-item-id', id);
    await at(source.instances.find(entry => entry.id === id).startTime);
  };
  const add = async id => {
    const entry = finalDocument.instances.find(item => item.id === id);
    entry.labels = [...entry.labels, { group: 'Play', name: 'Pass' }];
    await expect.poll(disk).toEqual(finalDocument);
  };
  await timeline.keyboard.press('Tab');
  await selected('second', 2);
  await expect(second).toBeFocused();
  await native.button('g').click();
  await add('second');
  await focusShortcutWindow(desktop, panel, until);
  await panel.keyboard.press('Tab');
  await selected('middle', 3);
  await panel.keyboard.press('g');
  await add('middle');
  await panel.keyboard.press('Shift+Tab');
  await selected('second', 2);
  await panel.getByRole('button', { name: '次の場面', exact: true }).click();
  await selected('middle', 3);
  await panel.keyboard.press('Tab');
  await selected('unselected', 4);
  await focusShortcutWindow(desktop, timeline, until);
  await timeline.keyboard.press('g');
  await add('unselected');
  await timeline.keyboard.press('Shift+Tab');
  await selected('middle', 3);
  await timeline.keyboard.press('Escape');
  await expect(status).toHaveCount(0);
  await timeline.getByTestId('timeline-row-header-carry').click();
  await expect(status).toHaveText('0/2');
  await verifyGroupedFind({
    app: desktop, timeline, panel, match, root, until, at, add, label: native.button('g'), status,
  });
  await focusShortcutWindow(desktop, timeline, until);
  await timeline.getByTestId('timeline-row-header-carry').click();
  await expect(status).toHaveText('0/2');
  await panel.getByRole('button', { name: 'コード', exact: true }).click();
  await expect(status).toHaveCount(0);
  await native.unchanged();
  await panel.close();
  mediaStep('report');
  const counted = await verifyInstanceCounts({
    desktop, root, openFile, timeline, until, at, disk, previous: finalDocument,
  });
  mediaStep('links');
  await checkToggle({desktop,root,openFile,disk,saved:counted,until,timeline});
  await checkToggle({desktop,root,openFile,disk,saved:counted,until,timeline,passive:true});
  await checkSwitchPair({desktop,root,openFile,disk,until,timeline});
  await linkEditing({desktop,root,openFile,disk,until,timeline});
  await orderedLabels({desktop,root,openFile,disk,until,timeline});
  await authoredScripts({desktop,root,openFile,disk,until,timeline});
  await stopMatch();

  const cold = await openMatch();
  for (const scene of counted.instances.filter(item => finalDocument.instances.some(scene => scene.id === item.id))) {
    const bar = cold.getByTestId('timeline-instance-' + scene.id);
    const label = await bar.getAttribute('aria-label');
    assert.ok(
      label.endsWith(' ' + scene.labels.map(({ name }) => name).join(', ')),
      label,
    );
  }
  assert.deepEqual(await disk(), counted);
  main = await desktop.firstWindow();
  await verifyInstanceCounts({
    desktop, root, openFile, timeline: cold, until, disk, previous: counted, cold: true,
  });
  await native.unchanged();
  await checkToggle({desktop,root,openFile,disk,saved:counted,until,timeline:cold,cold:true});
  await checkToggle({desktop,root,openFile,disk,saved:await disk(),until,timeline:cold,cold:true,passive:true});
  await checkSwitchPair({desktop,root,openFile,disk,until,timeline:cold,cold:true});
  await linkEditing({desktop,root,openFile,disk,until,timeline:cold,cold:true});
  await orderedLabels({desktop,root,openFile,disk,until,timeline:cold,cold:true});
  await authoredScripts({desktop,root,openFile,disk,until,timeline:cold,cold:true});
  const afterPair = await pairedRecording({desktop,root,openFile,disk,until,timeline:cold});
  await stopMatch();
  const reopened = await openMatch();
  for (const item of afterPair.slice(-4))
    await reopened.getByTestId('timeline-instance-' + item.id).waitFor();
  assert.deepEqual((await disk()).instances,afterPair);
  console.log('PASS cold paired recording: interval IDs, labels and timestamps');
  main=await desktop.firstWindow();
  await verifyWriterCopy({desktop,root,openFile,until,timeline:reopened,disk});
  assert.deepEqual((await disk()).instances,afterPair);
  const events = await phaseEvents({desktop,root,openFile,timeline:reopened,until,disk});
  const mixed = await authorMixed({desktop,root,openFile,until});
  await stopMatch();
  const phaseCold = await openMatch();
  main = await desktop.firstWindow();
  await phaseEvents({desktop,root,openFile,timeline:phaseCold,until,disk,cold:events});
  await resumeMixed({desktop,openFile,main,timeline:phaseCold,until,disk},mixed);
  await stopMatch();
  const base = await disk();
  await fs.writeFile(timelineFile, JSON.stringify({
    version:3, active:'Front', timelines:[
      {name:'Front',document:base},
      {name:'Review',document:{version:2,rows:[row],instances:[source.instances[2]]}},
    ],
  }));
  const front = await openMatch();
  main = await desktop.firstWindow();
  const recorded = await recordOffscreen({desktop,root,main,timeline:front,openFile,until,disk});
  await stopMatch();
  const restored = await openMatch();
  main = await desktop.firstWindow();
  await reopenOffscreen({main,timeline:restored,disk,recorded});
  console.log('Label row traversal: native click, panel and timeline keys, seek and cold disk passed');
  assert.equal(await fs.readFile(layoutFile, 'utf8'), layout);
  console.log(
    process.platform === 'darwin'
      ? 'Mac Shift+Option label click removed only matching selected labels; disk and cold render verified'
      : 'Non-Mac modified click retained ordinary add; disk and cold render verified',
  );
} catch (error) {
  mediaStep(mediaFailure(error));
  // Keep the original operation failure even if Quit stalls as well.
  await stopMatch().catch(() => mediaStep('shutdown-failed'));
  throw error;
} finally {
  await stopMatch();
  mediaStep('cleanup');
  await fs.rm(root, { recursive: true, force: true });
}
mediaStep('complete');
