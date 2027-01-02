import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

// Uses the saved fixtures from the paired recording and switch scenarios.
// Both timelines start with a common instance ID. No user documents involved.
export async function recordOffscreen({
  desktop,
  root,
  main,
  timeline,
  openFile,
  until,
  disk,
}) {
  const paths = ['North', 'Switches', 'Labels'].map((file) =>
    join(root, file + '.stcw'),
  );
  const originals = await Promise.all(paths.map((path) => readFile(path)));
  const focus = (page) => focusShortcutWindow(desktop, page, until);
  const seek = async (time) => {
    await timeline.evaluate(
      (t) =>
        window.electronAPI.timelineWindow.sendCommand({
          type: 'seek',
          time: t,
        }),
      time,
    );
    await until(
      () =>
        main
          .locator('#video_0_html5_api')
          .evaluate(
            (video, t) =>
              video.paused &&
              !video.seeking &&
              Math.abs(video.currentTime - t) < 0.04,
            time,
          ),
      'offscreen recording seek ' + time,
    );
  };
  const open = async (page, file, name) => {
    await focus(page);
    await desktop.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [path],
      });
    }, file);
    const opened = desktop.waitForEvent('window', { timeout: 15000 });
    await page.getByRole('button', { name, exact: true }).click();
    return opened;
  };
  const original = await disk();
  const rows = (document, i) => document.timelines[i].document.instances;
  const front = await openFile(paths[0]);
  await front.getByRole('button', { name: 'コード', exact: true }).click();
  await front
    .getByRole('combobox', { name: '追加窓の記録先' })
    .selectOption('Review');
  const back = await open(front, paths[1], '記録窓を追加');
  await expect(
    back.getByText('記録先「Review」（非表示）', { exact: true }),
  ).toBeVisible();
  const labels = await open(back, paths[2], '連動ラベルを開く');
  const button = (page, id) =>
    page.locator('[data-code-window-button="' + id + '"]');
  await expect(button(labels, 'stamp')).toBeVisible();
  await seek(1);
  await focus(front);
  await front.keyboard.press('k');
  await expect(button(front, 'same')).toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  await seek(2);
  await focus(back);
  await back.keyboard.press('k');
  await expect(button(back, 'record')).toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  await button(back, 'Beta').click();
  await expect(button(labels, 'stamp')).toContainText('Middle');
  await focus(labels);
  await labels.keyboard.press('g');
  await seek(4);
  await button(back, 'record').click();
  await expect.poll(async () => rows(await disk(), 1).length).toBe(2);
  const first = await disk();
  assert.deepEqual(rows(first, 0), rows(original, 0));
  assert.equal(first.active, 'Front');
  const item = rows(first, 1).at(-1);
  assert.equal(item.actionName, 'Phase test');
  assert.deepEqual(item.labels, [{ group: 'Stage', name: 'Middle' }]);
  assert.ok(
    Math.abs(item.startTime - 2) < 0.05 && Math.abs(item.endTime - 4) < 0.05,
  );
  await expect(
    timeline.getByTestId('timeline-instance-' + item.id),
  ).toHaveCount(0);
  await seek(6);
  await focus(timeline);
  await timeline.keyboard.press('k');
  await expect
    .poll(async () => rows(await disk(), 0).length)
    .toBe(rows(original, 0).length + 1);
  const ended = await disk();
  const north = rows(ended, 0).at(-1);
  assert.equal(north.actionName, 'Shared play');
  assert.deepEqual(north.labels ?? [], []);
  assert.ok(
    Math.abs(north.startTime - 1) < 0.05 && Math.abs(north.endTime - 6) < 0.05,
  );
  await back.getByRole('button', { name: '記録先を元に戻す' }).click();
  await expect
    .poll(async () => (await disk()).timelines[1])
    .toEqual(original.timelines[1]);
  assert.deepEqual(rows(await disk(), 0), rows(ended, 0));
  await back.getByRole('button', { name: '記録先をやり直す' }).click();
  await expect.poll(disk).toEqual(ended);
  for (const [type, expected] of [
    ['undo', rows(original, 0)],
    ['redo', rows(ended, 0)],
  ]) {
    await timeline.evaluate(
      (type) => window.electronAPI.timelineWindow.sendCommand({ type }),
      type,
    );
    await expect.poll(async () => rows(await disk(), 0)).toEqual(expected);
    assert.deepEqual((await disk()).timelines[1], ended.timelines[1]);
  }
  await Promise.all([labels.waitForEvent('close'), back.close()]);
  await front.close();
  for (const [i, path] of paths.entries())
    assert.deepEqual(await readFile(path), originals[i]);
  console.log(
    'PASS second timeline: same keys, concurrent recording, linked label by STATE, isolated history and source bytes',
  );
  // The earlier switch scenario stored a different Middle event on Front.
  // Establish the denominator on disk independently of the Report evaluator.
  for (const [index, start, end] of [[0, 5, 7], [1, 2, 4]]) {
    const phase = rows(ended, index).filter(r => r.actionName === 'Phase test');
    assert.equal(phase.length, 1);
    assert.deepEqual(phase[0].labels, [{ group: 'Stage', name: 'Middle' }]);
    assert.ok(Math.abs(phase[0].startTime - start) < 0.05);
    assert.ok(Math.abs(phase[0].endTime - end) < 0.05);
  }
  const file = join(root,'Across.stcw');
  const sources = [
    ['Across', '$n = COUNT "Stage":"Middle" FROM ALL TIMELINES WHERE ROW = "Phase test"\nIF ("Review" OPEN, SHOW $n)'],
    ['Front only', 'SHOW COUNT "Stage":"Middle" FROM "Front" WHERE ROW = "Phase test"'],
    ['Offscreen', 'SHOW COUNT "Stage":"Middle" FROM "Review" WHERE ROW = "Phase test"'],
    ['No matches', 'SHOW COUNT "Stage":"Missing" FROM ALL TIMELINES WHERE ROW = "Phase test"'],
  ];
  const buttons = sources.map(([name,scriptSource],i) => ({
    id:'read'+i, type:'inactive', x:5, y:50*i, width:150,height:40, name, scriptSource,
  }));
  const bytes = JSON.stringify({version:8,layout:{
    id:'counts',name:'Counts',buttons,canvasWidth:200,canvasHeight:220,
  }});
  await writeFile(file,bytes);
  const verify = async () => {
    const panel = await openFile(file);
    await panel.getByRole('button',{name:'Report',exact:true}).click();
    for (const [name,n] of [['Across',2],['Front only',1],['Offscreen',1],['No matches',0]]) {
      const cell = panel.getByRole('region',{name,exact:true});
      await expect(cell.getByText(n + '件',{exact:true})).toBeVisible();
      await expect(cell.getByRole('button')).toHaveCount(0);
    }
    await panel.close();
    assert.equal(await readFile(file,'utf8'),bytes);
    assert.deepEqual(await disk(), ended);
  };
  await verify();
  return { ended, item, north, verify };
}
export async function reopenOffscreen({ main, timeline, disk, recorded }) {
  const { ended, item, north } = recorded;
  await timeline.getByTestId('timeline-instance-' + north.id).waitFor();
  assert.deepEqual(await disk(), ended);
  await recorded.verify();
  await main.getByRole('combobox', { name: '表示するタイムライン' }).click();
  await main.getByRole('option', { name: 'Review', exact: true }).click();
  const saved = timeline.getByTestId('timeline-instance-' + item.id);
  await expect(saved).toHaveAttribute('aria-label', /Middle/);
  await expect(
    timeline.getByTestId('timeline-instance-' + north.id),
  ).toHaveCount(0);
  await expect.poll(async () => (await disk()).active).toBe('Review');
  assert.deepEqual(
    (await disk()).timelines[1].document.instances,
    ended.timelines[1].document.instances,
  );
  console.log(
    'PASS cold second timeline: active destination preserved, isolated IDs, linked label and times',
  );
}

// Run after the ordinary live scenario on the app's new synthetic capture.
// The player stays rewound. The explicit capture clock must advance independently.
export async function captureOffscreen({
  desktop,
  root,
  front,
  until,
  capture,
  readCollection,
  frozen,
  before,
}) {
  const { openArchivedFields } =
    await import('./e2e-native-recording-fields.mjs');
  const offer = front.getByRole('button', { name: '収録に記録先を追加' });
  await offer.click();
  await front.getByRole('button', { name: 'やめる', exact: true }).click();
  assert.equal((await readCollection()).version, 2);
  await offer.click();
  await front.getByRole('button', { name: 'メインとサブを作成' }).click();
  await expect(front.getByRole('combobox', { name: '追加窓の記録先' })).toHaveValue('サブ');
  const archive = await openArchivedFields({
    desktop,
    root,
    name: 'script-fields',
    openFile: async (path) => {
      await desktop.evaluate(({ dialog }, path) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [path],
        });
      }, path);
      const opening = desktop.waitForEvent('window', { timeout: 15000 });
      await front.getByRole('button', { name: '記録窓を追加' }).click();
      const page = await opening;
      await expect(
        page.getByText('記録先「サブ」（非表示）', { exact: true }),
      ).toBeVisible();
      return page;
    },
  });
  const back = archive.page;
  const clock = back.getByRole('button', { name: 'Capture（収録時刻で記録）' });
  await expect(clock).toHaveAttribute('aria-pressed', 'false');
  await clock.click();
  await expect(back.getByRole('status', { name: '記録の基準時刻' })).toHaveText(
    '収録時刻で記録中',
  );
  await focusShortcutWindow(desktop, back, until);
  const start = (await capture()).elapsedSeconds;
  await back.keyboard.press('c');
  await expect(archive.button('c')).toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  await archive.button('C').click();
  await until(
    async () => (await capture()).elapsedSeconds > start + 1,
    'advance capture only',
  );
  await archive.button('c').click();
  const end = (await capture()).elapsedSeconds;
  await until(
    async () =>
      (await readCollection())?.timelines?.[1].document.instances.length === 1,
    'background capture commit',
  );
  const saved = await readCollection();
  assert.equal(saved.active, 'メイン');
  assert.deepEqual(saved.timelines[0].document.instances, before);
  const row = saved.timelines[1].document.instances[0];
  assert.equal(row.actionName, 'Away input Lineout');
  assert.deepEqual(row.labels, [
    { group: 'Set Piece', name: 'Away input Throw' },
  ]);
  assert.ok(
    row.startTime > frozen + 5 &&
      row.startTime >= start - 0.5 &&
      row.endTime > row.startTime &&
      row.endTime <= end,
  );
  await archive.unchanged();
  await back.close();
  console.log(
    'PASS hidden Capture: explicit destination, native key and label, active timeline unchanged',
    row.startTime,
    row.endTime,
  );
  return saved.timelines[1];
}
