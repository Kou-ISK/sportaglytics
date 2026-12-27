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
    {
      id: 'selected',
      name: 'Second zone',
      type: 'movie',
      scriptSource:
        '$set = "Place":"Zone 1" AND "Time":"Second Half" WHERE ROW = "Defense" LIMIT 1\nSHOW COUNT $set\nSHOW $set',
    },
    {
      id: 'timer',
      name: 'Zone movie',
      type: 'movie',
      scriptSource: [
        '$zone = LABEL "Zone 1"',
        '$period = LABEL "Second Half"',
        'SHOW COUNT $zone AND $period WHERE ROW = "Defense"',
        'SHOW $zone',
      ].join('\n'),
    },
    {
      id: 'during',
      name: 'Inside first attack',
      type: 'movie',
      scriptSource: [
        '$set = OVERLAP("Place":"Zone 1" AND "Time":"First Half" WHERE ROW = "Attack", INSTANCES WHERE ROW = "Zone marker")',
        'SHOW $set WHERE ROW = "Zone marker"',
        '$n = COUNT $set WHERE ROW = "Zone marker"',
        'SHOW $n',
      ].join('\n'),
    },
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
      canvasHeight: 354,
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
  // The same two conditions must reach the recorded scene from both
  // surfaces, including after a new process opens the saved document.
  const recorded = await read();
  const sourceId = (name, start) => {
    const found = recorded.filter((item) =>
      item.actionName === name && Math.abs(item.startTime - start) < 0.04);
    assert.equal(found.length, 1);
    assert.ok(found[0].id);
    return found[0].id;
  };
  const markerId = sourceId('Zone marker', 2);
  const defenseId = sourceId('Defense', 5);
  // The declared label set spans both phases. The count is narrower.
  await expect(button('timer').locator('output')).toHaveText('1');
  await review(main, button('timer'), 2, [2, 5], sourceId('Attack', 2));
  await review(main, button('selected'), 1, [5, 8], defenseId);
  await review(main, button('during'), 1, [2, 2.75], markerId);
  await mode('Report');
  const timer = page.getByRole('region', { name: 'Zone movie', exact: true });
  await expect(timer).toContainText('行「Defense」 · 1件');
  await expect(timer).toContainText('全行「Zone 1」 2件');
  await review(main, timer.getByRole('button',{name:'場面を再生'}), 1, [5,8], defenseId);
  const movie = page.getByRole('region', { name: 'Second zone', exact: true });
  await expect(movie).toContainText('1件');
  await review(main, movie.getByRole('button', { name: '場面を再生' }), 1, [5, 8], defenseId);
  const marker = page.getByRole('region', { name: 'Inside first attack', exact: true });
  await expect(marker).toContainText('1件');
  await review(main, marker.getByRole('button', { name: '場面を再生' }), 1, [2, 2.75], markerId);
  assert.deepEqual(await read(), recorded);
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

// Run only after the unchanged continuous playback sample. The same STCW
// is used on both clocks, with the review playhead frozen for the second pass.
export async function phaseClocks({
  desktop,
  main,
  timeline,
  root,
  pkg,
  seek,
}) {
  const source = join(root, 'Clock events.stcw');
  const bytes = eventFile();
  await writeFile(source, bytes);
  const disk = async () =>
    JSON.parse(await readFile(join(pkg, 'timeline.json'), 'utf8')).instances;
  const until = (fn, message) =>
    expect.poll(fn, { message, timeout: 10000 }).toBe(true);
  await focusShortcutWindow(desktop, main, until);
  const opened = desktop.waitForEvent('window', { timeout: 15000 });
  await desktop.evaluate(({ dialog, Menu }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
    Menu.getApplicationMenu().getMenuItemById('open-code-window-file').click();
  }, source);
  const page = await opened;
  await page.getByRole('button', { name: 'コード', exact: true }).click();
  const button = (id) => page.locator('[data-code-window-button="' + id + '"]');
  const toggle = page.getByRole('button', {
    name: 'Capture（収録時刻で記録）',
  });
  const press = async (k) => {
    await focusShortcutWindow(desktop, timeline, until);
    await timeline.keyboard.press(k);
  };
  const active = (id) =>
    expect(button(id)).toHaveAttribute('data-code-window-recording', 'true');
  const read = async () => {
    try {
      return await disk();
    } catch (e) {
      if (e instanceof SyntaxError) return [];
      throw e;
    }
  };
  const initial = await disk();
  let prior = initial;
  for (const live of [false, true]) {
    if (live) await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', String(live));
    const move = async (t) => {
      if (!live) await seek(t);
    };
    await move(2);
    await button('zone').click();
    for (let i = 0; i < 2; i++) {
      const time = 3 + i * 4;
      await move(time);
      if (i) await press('d');
      else await button('code0').click();
      await active('code' + i);
      await move(time + 1);
      const rowCount = async (name, n) =>
        expect
          .poll(
            async () =>
              (await read())
                .slice(prior.length)
                .filter((x) => x.actionName === name).length,
          )
          .toBe(n);
      await rowCount('Switch marker', i + 1);
      if (i) await press('j');
      else await button('half0').click();
      if (i) await button('zone').click();
      else await press('g');
      await move(time + 2);
      await rowCount('Zone marker', i + 1);
    }
    await move(10);
    await button('code1').click();
    await expect.poll(async () => (await read()).length).toBe(prior.length + 6);
    const saved = await disk();
    assert.deepEqual(saved.slice(0, prior.length), prior);
    const rows = saved.slice(prior.length);
    const find = (name) =>
      rows
        .filter((x) => x.actionName === name)
        .sort((a, b) => a.startTime - b.startTime);
    for (const [i, name] of phases.entries()) {
      const [phase] = find(name),
        marker = find('Switch marker')[i],
        zone = find('Zone marker')[i];
      assert.deepEqual(phase.labels.map((l) => [l.group, l.name]).sort(), [
        ['Place', 'Zone 1'],
        ['Time', halves[i]],
      ]);
      assert.deepEqual(marker.labels, [{ group: 'Phase', name }]);
      assert.ok(Math.abs(marker.startTime + 0.5 - phase.startTime) < 0.001);
      for (const item of [marker, zone])
        assert.ok(Math.abs(item.endTime - item.startTime - 0.75) < 0.001);
      assert.ok(
        zone.startTime + 0.5 > phase.startTime &&
          zone.endTime <= phase.endTime + 0.001,
      );
      if (!live) {
        assert.ok(Math.abs(phase.startTime - (3 + 4 * i)) < 0.02);
        assert.ok(Math.abs(phase.endTime - (i ? 10 : 7)) < 0.02);
      } else assert.ok(phase.startTime > 20);
    }
    assert.equal(find('Attack')[0].endTime, find('Defense')[0].startTime);
    for (const { id, expected } of cards)
      await expect(button(id).locator('output')).toHaveText(
        String(expected * (live ? 2 : 1)),
      );
    if (live)
      assert.ok(
        Math.abs(
          (await timeline.evaluate(() => globalThis.captureClock.currentTime)) -
            10,
        ) < 0.02,
      );
    console.log(
      'PASS phase events',
      live ? 'Capture' : 'delayed',
      rows.map((x) => [x.actionName, x.startTime, x.endTime]),
    );
    prior = saved;
  }
  await page.close();
  assert.equal(await readFile(source, 'utf8'), bytes);
  return prior.slice(initial.length);
}
