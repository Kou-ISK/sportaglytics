import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { review } from './e2e-observe-report.mjs';

const phases = ['Attack', 'Defense'];
const halves = ['First Half', 'Second Half'];
const cards = phases.flatMap((row, i) =>
  halves.map((half, j) => ({
    row,
    half,
    id: 'count' + i + j,
    name: row + ' ' + half,
    expected: Number(i === j),
  })),
);

function eventFile() {
  const label = (id, name, labelValue, hotkey) => ({
    id,
    name,
    labelValue,
    type: 'label',
    labelTargetMode: 'linked',
    hotkey,
  });
  const marker = (id) => ({
    id,
    name: id,
    leadTimeSeconds: 0.5,
    lagTimeSeconds: 0.25,
    recordingMode: 'single-click',
  });
  const buttons = [
    ...phases.map((name, i) => ({
      id: 'code' + i,
      name,
      scriptIdentifier: 'phase' + i,
      hotkey: i ? 'd' : 'a',
    })),
    marker('Switch marker'),
    marker('Zone marker'),
    ...phases.map((_, i) => ({
      ...label('phase' + i, 'Phase', 'Unresolved'),
      scriptSource: 'RENAME #"phase' + i + '"',
    })),
    label('zone', 'Place', 'Zone 1', 'g'),
    ...halves.map((value, i) =>
      label('half' + i, 'Time', value, i ? 'j' : 'h'),
    ),
    ...cards.map(({ name, id, half, row }) => ({
      type: 'inactive',
      id,
      name,
      scriptSource:
        '$n = COUNT "Place":"Zone 1" AND "Time":"' +
        half +
        '" WHERE ROW = "' +
        row +
        '"\nSHOW $n',
    })),
  ].map((b, i) => ({
    type: 'action',
    x: 10 + (i % 3) * 154,
    y: 10 + Math.floor(i / 3) * 54,
    width: 148,
    height: 44,
    ...b,
  }));
  const buttonLinks = [
    ['exclusive', 'code0', 'code1'],
    ['activate', 'zone', 'Zone marker'],
    ...phases.flatMap((_, i) => [
      ['start', 'code' + i, 'Switch marker'],
      ['start', 'code' + i, 'phase' + i],
      ['exclusive', 'phase' + i, 'Switch marker'],
      ...['zone', 'half0', 'half1'].map((id) => ['exclusive', id, 'code' + i]),
    ]),
  ].map(([type, fromButtonId, toButtonId], i) => ({
    id: 'edge' + i,
    type,
    fromButtonId,
    toButtonId,
  }));
  return JSON.stringify({
    version: 8,
    layout: {
      id: 'events',
      name: 'Events',
      canvasWidth: 480,
      canvasHeight: 300,
      buttons,
      buttonLinks,
    },
  });
}

export async function phaseEvents({
  desktop,
  root,
  openFile,
  timeline,
  until,
  disk,
  cold,
}) {
  const source = join(root, 'Events.stcw'),
    copy = join(root, 'Events copy.stcw');
  const bytes = eventFile();
  if (!cold) await writeFile(source, bytes);
  const page = await openFile(cold ? copy : source);
  const main = await desktop.firstWindow();
  const video = main.locator('#video_0_html5_api');
  const button = (id) => page.locator('[data-code-window-button="' + id + '"]');
  const mode = (name) =>
    page.getByRole('button', { name, exact: true }).click();
  const key = async (k) => {
    await focusShortcutWindow(desktop, timeline, until);
    await timeline.keyboard.press(k);
  };
  const seek = async (t) => {
    await timeline.evaluate(
      (time) =>
        window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time }),
      t,
    );
    await until(
      () =>
        video.evaluate(
          (v, t) =>
            v.paused && !v.seeking && Math.abs(v.currentTime - t) < 0.04,
          t,
        ),
      'phase at ' + t,
    );
  };
  const active = async (id) =>
    expect(button(id)).toHaveAttribute('data-code-window-recording', 'true');
  const stopped = async (id) =>
    expect(button(id)).not.toHaveAttribute(
      'data-code-window-recording',
      'true',
    );
  const read = async () => (await disk()).instances;
  const before = await read();
  if (cold) assert.deepEqual(before, cold);
  await mode('コード');
  if (!cold) {
    await seek(1);
    await button('zone').click();
    await seek(2);
    await stopped('Zone marker');
    await button('code0').click();
    await active('code0');
    await active('Switch marker');
    await seek(2.5);
    await stopped('Switch marker');
    await button('half0').click();
    await key('g');
    await active('Zone marker');
    await seek(3);
    await stopped('Zone marker');
    await seek(5);
    await key('d');
    await active('code1');
    await stopped('code0');
    await active('Switch marker');
    await seek(5.5);
    await stopped('Switch marker');
    await key('j');
    await button('zone').click();
    await active('Zone marker');
    await seek(6);
    await stopped('Zone marker');
    await seek(8);
    await button('code1').click();
    await stopped('code1');
    await key('g');
    await seek(9);
    await stopped('Zone marker');
    await expect
      .poll(async () => (await read()).length)
      .toBe(before.length + 6);
    const saved = await read();
    assert.deepEqual(saved.slice(0, before.length), before);
    const added = saved.slice(before.length);
    assert.equal(new Set(added.map((x) => x.id)).size, 6);
    const check = (row, start, end, labels) => {
      const found = added.filter(
        (x) =>
          x.actionName === row &&
          Math.abs(x.startTime - start) < 0.04 &&
          Math.abs(x.endTime - end) < 0.04,
      );
      assert.equal(found.length, 1, JSON.stringify(added));
      assert.deepEqual(
        (found[0].labels ?? []).map((l) => [l.group, l.name]).sort(),
        labels,
      );
    };
    phases.forEach((row, i) => {
      const t = i ? 5 : 2;
      check(row, t, t + 3, [
        ['Place', 'Zone 1'],
        ['Time', halves[i]],
      ]);
      check('Switch marker', t - 0.5, t + 0.25, [['Phase', row]]);
      check('Zone marker', t, t + 0.75, []);
    });
  }
  for (const { id, expected } of cards)
    await expect(button(id).locator('output')).toHaveText(String(expected));
  await mode('Report');
  for (const { name, row, expected } of cards) {
    const cell = page.getByRole('region', { name, exact: true });
    await expect(cell).toContainText('行「' + row + '」 · ' + expected + '件');
    const trigger = cell.getByRole('button', { name: '場面を再生' });
    if (expected)
      await review(main, trigger, 1, row === phases[0] ? [2, 5] : [5, 8]);
    else await expect(trigger).toBeDisabled();
  }
  if (!cold) {
    await desktop.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    }, copy);
    await mode('別名保存');
    await expect
      .poll(
        async () =>
          JSON.parse(await readFile(copy, 'utf8').catch(() => '{}')).layout
            ?.buttonLinks,
      )
      .toEqual(JSON.parse(bytes).layout.buttonLinks);
  }
  await page.close();
  assert.equal(await readFile(source, 'utf8'), bytes);
  const final = await read();
  if (cold) assert.deepEqual(final, cold);
  else assert.equal(final.length, before.length + 6);
  console.log(
    'PASS phase events ' +
      (cold ? 'cold copy' : 'click + timeline keys') +
      ': separate phases, markers, labels, Report 1/0/0/1 and scene playback',
  );
  return final;
}
