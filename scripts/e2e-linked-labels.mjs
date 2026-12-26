import { mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

export async function verifyLinkedLabels(options, openArchivedFields) {
  const {
    desktop,
    root,
    until,
    controls,
    readTimeline,
    seek,
    at,
    capture,
    isPaused,
  } = options;
  const before = (await readTimeline()).instances;
  const baseline = before.filter(
    (row) =>
      row.actionName === 'Drive' &&
      row.labels?.some((label) =>
        ['Checked', 'Review Fast phase'].includes(label.name),
      ),
  ).length;
  const openFile = async (filePath, action = '連動ラベルを開く') => {
    await desktop.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [path],
      });
    }, filePath);
    const opened = desktop.waitForEvent('window', { timeout: 15000 });
    await controls.page
      .getByRole('button', { name: action, exact: true })
      .click();
    return opened;
  };
  const reader = await openArchivedFields({
    desktop,
    root,
    openFile: (path) => openFile(path),
    name: 'Joint',
  });
  const focus = (page) => focusShortcutWindow(desktop, page, until);
  const meter = () => reader.button('x').locator('output');
  const byId = id => {
    const b = controls.layout.buttons.find(item => item.scriptIdentifier === id);
    return controls.page.locator('[data-code-window-button="' + b.id + '"]');
  };
  const signal = controls.button('s');
  const visualState = async (window, running) => {
    const target = window.button('s');
    await expect(target).toHaveCSS('z-index', running ? '2' : '0');
    await expect(target).toHaveCSS('opacity', running ? '1' : '0.4');
    if (!running) {
      await expect(target.locator('output')).toHaveCount(0);
      return;
    }
    await expect(target).toHaveCSS('background-color', 'rgba(0, 255, 0, 0.5)');
    await expect(target.locator('[data-code-window-title]')).toHaveCSS('color', 'rgb(255, 0, 0)');
    await expect(target.locator('output')).toHaveCSS('color', 'rgb(0, 0, 255)');
    await expect(target.locator('output')).toHaveText('OK signal');
  };
  await expect(byId('art0')).toHaveCSS('background-image', /data:image\/png/);
  await expect(byId('art0')).toHaveCSS('z-index', '2');
  await expect(byId('art0')).toBeVisible();
  await expect(byId('art1')).toHaveCSS('visibility', 'hidden');
  await expect(byId('underlay')).toHaveCSS('z-index', '1');
  await visualState(controls, false);
  const priorLabels = before.filter(row => row.actionName === 'Drive')
    .flatMap(row => row.labels ?? []).length;
  const withoutReview = before.filter(row => row.actionName === 'Drive' &&
    !row.labels?.some(tag => tag.name === 'Checked')).length;
  const union = before.filter(row => row.actionName === 'Drive' &&
    row.labels?.some(tag => ['Checked', 'Review Fast phase', 'Local Fast phase'].includes(tag.name))).length;
  const checkTotals = async (expected) => {
    await expect(controls.button('n').locator('output')).toHaveText(String(withoutReview));
    await expect(controls.button('m').locator('output')).toHaveText(String(union + expected - baseline));
    const total = priorLabels + 8 * (expected - baseline);
    for (const entry of [controls.button('f'), reader.button('a')])
      await expect(entry.locator('output')).toHaveText(String(total));
    await expect(controls.button('h').locator('output')).toHaveText(String(expected));
    const difference = controls.button('a').locator('output');
    await expect(difference).toHaveText(String(expected));
    await expect(difference).toHaveCSS('color', expected ? 'rgb(0, 255, 0)' : 'rgb(255, 0, 0)');
    for (const entry of [
      controls.button('i'),
      reader.button('i'),
      reader.button('y'),
    ])
      await expect(entry.locator('output')).toHaveText(String(expected));
  };
  await checkTotals(baseline);
  // A second explicit document with the SAME saved button names and IDs.
  // The reference is absent before open, not a stopped Code.
  const partner = reader.button('r').locator('output');
  await expect(partner).toHaveCount(0);
  await focus(controls.page);
  const assist = await openArchivedFields({
    desktop,
    root,
    name: 'Assist',
    fixture: 'Play',
    openFile: (path) => openFile(path, '記録窓を追加'),
  });
  // The package can publish STATE before the new window has even mounted
  // its canvas. Establish that the operator can see the intended document.
  await expect(
    assist.page.getByText('追加の記録窓「Assist」', { exact: true }),
  ).toBeVisible();
  await expect(assist.button('u')).toBeVisible();
  await expect(controls.page.getByTitle('Play', { exact: true })).toBeVisible();
  await expect(reader.button('k').locator('output')).toHaveText('start');
  await expect(reader.button('m').locator('output')).toHaveText(
    String(baseline),
  );
  await expect(partner).toHaveText('0');
  await expect(partner).toHaveCSS('color', 'rgb(255, 0, 0)');
  await expect(reader.button('m').locator('output')).toHaveCSS('color', 'rgb(255, 0, 0)');
  if (capture) {
    await assist.page
      .getByRole('button', { name: 'Capture（収録時刻で記録）' })
      .click();
    await expect(
      assist.page.getByRole('status', { name: '記録の基準時刻' }),
    ).toHaveText('収録時刻で記録中');
  }
  const title = (entry, value) =>
    expect(entry.locator('[data-code-window-title]')).toHaveText(value);
  const checkChoice = async (writer, ready) => {
    const label = writer.button('j');
    await title(label, ready ? 'Context Entry' : '');
    await expect(label).toHaveCSS('z-index', ready ? '2' : '0');
    await expect(label).toHaveCSS('opacity', ready ? '1' : '0.25');
    if (ready) {
      await expect(label.locator('output')).toHaveText('Context Entry');
      await expect(label.locator('output')).toHaveCSS('color', 'rgb(0, 0, 255)');
    } else {
      await expect(label.locator('output')).toHaveCount(0);
    }
  };
  await checkChoice(controls, false);
  await expect(meter()).toHaveText('0');
  await expect(reader.button('g').locator('output')).toHaveText('Entry');
  await expect(reader.button('o').locator('output')).toHaveText('Drive');
  await focus(reader.page);
  await reader.page.keyboard.press('u');
  if (at === 4 && !capture) {
    assert.ok(await isPaused());
    await reader.page.keyboard.press('Space');
    await until(async () => !(await isPaused()), 'play from reference window');
    await reader.page.keyboard.press('Space');
    await until(isPaused, 'pause from reference window');
  }
  if (!capture) await seek(at - 2);
  const begin = capture ? (await capture()).elapsedSeconds : at - 2;
  await focus(controls.page);
  await controls.page.keyboard.press('u');
  await expect(meter()).toHaveText('1');
  await visualState(controls, true);
  await visualState(assist, false);
  await checkChoice(controls, true);
  await checkChoice(assist, false);
  if (capture || at === 4) await controls.page.keyboard.press('j');
  else await controls.button('j').click();
  if (capture || at === 10) await controls.page.keyboard.press('s');
  else await signal.click(); // Playwright checks that the overlapping label cannot receive this click.
  await title(controls.button('g'), 'Local Fast phase');
  await expect(controls.button('g').locator('output')).toHaveText('Fast phase');
  await expect(controls.button('g')).toHaveCSS('background-color', 'rgb(0, 204, 102)');
  await title(reader.button('u'), 'Review Fast phase');
  await title(reader.button('d'), 'Checked');
  await title(reader.button('p'), 'Noted');
  await title(reader.button('b'), 'Drive Fast phase');
  await checkTotals(baseline);
  const startLimit = capture ? (await capture()).elapsedSeconds : begin;
  await title(reader.button('j'), '');
  await focus(reader.page);
  await reader.page.keyboard.press('j');
  await focus(assist.page);
  await assist.page.keyboard.press('u');
  await expect(assist.button('u')).toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  await expect(partner).toHaveText('1');
  await expect(partner).toHaveCSS('color', 'rgb(0, 255, 0)');
  await expect(reader.button('m').locator('output')).toHaveCSS('color', 'rgb(0, 255, 0)');
  await title(reader.button('j'), 'Both Fast phase');
  await expect(reader.button('j').locator('output')).toHaveText('Fast phase / Fast phase');
  await focus(reader.page);
  if (capture || at === 4) await reader.page.keyboard.press('j');
  else await reader.button('j').click();
  await assist.page
    .getByRole('button', { name: '記録中のコードをすべて取り消す' })
    .click();
  await expect(partner).toHaveText('0');
  await expect(partner).toHaveCSS('color', 'rgb(255, 0, 0)');
  await expect(reader.button('m').locator('output')).toHaveCSS('color', 'rgb(255, 0, 0)');
  await title(reader.button('j'), '');
  await expect(reader.button('j').locator('output')).toHaveCount(0);
  await assist.page.close();
  await expect(partner).toHaveCount(0);
  await expect(reader.button('k').locator('output')).toHaveCount(0);
  await expect(meter()).toHaveText('1');
  await assist.unchanged();
  if (!capture && at === 4) {
    await focus(controls.page);
    const next = await openArchivedFields({
      desktop, root, name: 'Assist', fixture: 'Play',
      openFile: (path) => openFile(path, '記録窓を追加'),
    });
    await expect(next.button('u')).toBeVisible();
    await expect(partner).toHaveText('0');
    await expect(partner).toHaveCSS('color', 'rgb(255, 0, 0)');
    await expect(reader.button('j').locator('output')).toHaveCount(0);
    // Two independent copies have matching filenames, titles, and button
    // IDs. Select by the badge shown on each live writer, never by order.
    await focus(controls.page);
    const twin = await openArchivedFields({
      desktop, root: await mkdtemp(join(root, 'alternate-')),
      name: 'Assist', fixture:'Play',
      openFile: path => openFile(path, '記録窓を追加'),
    });
    const picker = controls.page.getByRole('combobox', {name:'参照先「Assist」'});
    const select = async (w) => {
      const badge = await w.page.getByTitle('同名の記録窓を区別するための一時番号').textContent();
      const id = badge.split(' ').pop();
      assert.match(id, /^[a-f0-9]{8}$/);
      await focus(controls.page);
      await picker.selectOption(await picker.locator('option').filter({hasText:id}).getAttribute('value'));
    };
    await expect(picker).toHaveValue('');
    await expect(partner).toHaveCount(0);
    // The opener receives the new reference before the additional window
    // has mounted. Establish the visible Code surface and initial value
    // before sending the first key to the new document.
    await expect(twin.button('u')).toBeVisible();
    await select(twin);
    await expect(partner).toHaveText('0');
    await focus(twin.page);
    await twin.page.keyboard.press('u');
    await expect(twin.button('u')).toHaveAttribute('data-code-window-recording','true');
    await expect(partner).toHaveText('1');
    await select(next);
    await expect(partner).toHaveText('0');
    await next.page.close();
    await expect(picker).toHaveValue('');
    await expect(partner).toHaveCount(0);
    await title(reader.button('j'), '');
    await focus(reader.page);
    await reader.page.keyboard.press('j');
    await select(twin);
    await expect(partner).toHaveText('1');
    await twin.page.getByRole('button', {name:'記録中のコードをすべて取り消す'}).click();
    await expect(partner).toHaveText('0');
    await twin.page.close();
    await expect(partner).toHaveCount(0);
    await twin.unchanged();
    console.log('PASS duplicate writer selection, retired source and inert key');
    await next.unchanged();
    console.log('PASS named writer reconnect, idle and disconnected states');
  }
  await controls.button('g').click();
  await focus(reader.page);
  // The same assignment as the source Code must only label this interval.
  if (capture || at === 4) await reader.page.keyboard.press('u');
  else await reader.button('u').click();
  await reader.button('d').click();
  if (capture || at === 4) {
    await reader.page.keyboard.press('b');
    await reader.button('p').click();
  } else {
    await reader.button('b').click();
    await reader.page.keyboard.press('p');
  }
  // Pure totals stay read-only even if the source Code uses the same key.
  await reader.page.keyboard.press('i');
  await reader.page.keyboard.press('q');
  await expect(meter()).toHaveText('1');
  if (!capture) await seek(at - 1);
  else
    await until(
      async () => (await capture()).elapsedSeconds > startLimit + 0.5,
      'linked Capture interval',
    );
  await focus(controls.page);
  const end = capture ? (await capture()).elapsedSeconds : at - 1;
  await controls.button('u').click();
  await expect(meter()).toHaveText('0');
  const endLimit = capture ? (await capture()).elapsedSeconds : end;
  await visualState(controls, false);
  await expect(controls.button('g').locator('output')).toHaveCount(0);
  await checkChoice(controls, false);
  // A closed guard must not forward to the most recent instance.
  await controls.button('j').click();
  await checkTotals(baseline + 1);
  await title(reader.button('b'), '');
  await title(reader.button('p'), '');
  await focus(reader.page);
  await reader.page.keyboard.press('p');
  await reader.page.keyboard.press('u');
  await until(
    async () => (await readTimeline()).instances.length === before.length + 1,
    'one cross-window interval',
  );
  const saved = (await readTimeline()).instances;
  const row = saved.find((c) => !before.some((old) => c.id === old.id));
  assert.deepEqual(
    saved.filter((c) => c !== row),
    before,
  );
  assert.equal(row.actionName, 'Drive');
  const margin = capture ? 0.5 : 0.04;
  assert.ok(
    row.startTime < row.endTime &&
      row.startTime >= begin - margin &&
      row.startTime <= startLimit + margin &&
      row.endTime >= end - margin &&
      row.endTime <= endLimit + margin,
    JSON.stringify({ row, begin, startLimit, end, endLimit }),
  );
  assert.deepEqual(row.labels.map((l) => [l.group, l.name]).sort(), [
    ['Context', 'Drive Fast phase'],
    ['Decision', 'Context Entry'],
    ['Drive', 'Noted'],
    ['Remote', 'Review Fast phase'],
    ['Review', 'Confirm'],
    ['Same', 'Local Fast phase'],
    ['State', 'Checked'],
    ['Timeout', 'Both Fast phase'],
  ]);
  console.log(
    'PASS state filter, label group and linked OR count',
    baseline,
    'to',
    baseline + 1,
  );
  console.log('PASS exclusive local layers, EXIT before rename, window groups, NOT and OR sets', capture ? 'Capture' : at);
  console.log('PASS local dynamic relay, palette and joint conditional display', capture ? 'Capture' : at);
  console.log('PASS conditional layer, group and value, independent writers and saved label', capture ? 'Capture' : at);
  console.log('PASS picture layers, state and EXIT, stacked click or key and saved label', capture ? 'Capture' : at);
  console.log('PASS label tally, pair and comparison color through writer and reader', capture ? 'Capture' : at);
  await reader.page.close();
  if (!capture && (at === 4 || at === 16)) {
    await focus(controls.page);
    await controls.page
      .getByRole('button', { name: 'Report', exact: true })
      .click();
    const total = controls.page.getByRole('region', {name:'Label total', exact:true});
    await expect(total).toContainText('延べ' + (priorLabels + 8) + '件');
    await expect(total).toContainText('行「Drive」 · ' + (baseline + 1) + '件');
    const missing = controls.page.getByRole('region', {name:'Without review', exact:true});
    await expect(missing).toContainText('ラベル「Checked」 なし');
    await expect(missing).toContainText('行「Drive」 · ' + withoutReview + '件');
    const set = controls.page.getByRole('region', {name:'Review set', exact:true});
    await expect(set).toContainText('または 「Local Fast phase」');
    await expect(set).toContainText('行「Drive」 · ' + (union + 1) + '件');
    await expect(set.getByRole('button', {name:'場面を再生',exact:true})).toBeEnabled();
    for (const name of ['Score', 'Evidence']) {
      const section = controls.page.getByRole('region', { name, exact: true });
      await expect(section).toContainText(
        '行「Drive」 · ' + (baseline + 1) + '件',
      );
      await expect(section).toContainText(
        '「Checked」 または 「Review Fast phase」',
      );
      await expect(
        section.getByRole('button', { name: '場面を再生', exact: true }),
      ).toBeEnabled();
    }
    await controls.page
      .getByRole('button', { name: 'コード', exact: true })
      .click();
    assert.deepEqual((await readTimeline()).instances, saved);
    console.log('PASS Report pair and live counts agree', at);
  }
  await reader.unchanged();
  await controls.unchanged();
  console.log(
    'PASS linked windows: two named writers, CODE ID, state, output relay, cancel, label target, original bytes',
    capture ? 'Capture' : at,
  );
  return row;
}
