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
  const openFile = async (filePath) => {
    await desktop.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [path],
      });
    }, filePath);
    const opened = desktop.waitForEvent('window', { timeout: 15000 });
    await controls.page
      .getByRole('button', { name: '連動ラベルを開く' })
      .click();
    return opened;
  };
  const reader = await openArchivedFields({
    desktop,
    root,
    openFile,
    name: 'Review',
  });
  const focus = (page) => focusShortcutWindow(desktop, page, until);
  const meter = () => reader.button('x').locator('output');
  const checkTotals = async (expected) => {
    for (const entry of [
      controls.button('i'),
      reader.button('i'),
      reader.button('y'),
    ])
      await expect(entry.locator('output')).toHaveText(String(expected));
  };
  await checkTotals(baseline);
  const title = (entry, value) =>
    expect(entry.locator('[data-code-window-title]')).toHaveText(value);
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
  await title(controls.button('g'), 'Local Fast phase');
  await title(reader.button('u'), 'Review Fast phase');
  await title(reader.button('d'), 'Checked');
  await title(reader.button('b'), 'Drive Fast phase');
  await checkTotals(baseline);
  const startLimit = capture ? (await capture()).elapsedSeconds : begin;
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
  await checkTotals(baseline + 1);
  await title(reader.button('b'), '');
  await focus(reader.page);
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
    ['Drive', 'Noted'],
    ['Remote', 'Review Fast phase'],
    ['Same', 'Local Fast phase'],
    ['State', 'Checked'],
  ]);
  console.log(
    'PASS state filter, label group and linked OR count',
    baseline,
    'to',
    baseline + 1,
  );
  await reader.page.close();
  if (!capture && (at === 4 || at === 16)) {
    await focus(controls.page);
    await controls.page
      .getByRole('button', { name: 'Report', exact: true })
      .click();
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
    'PASS linked windows: state, output relay, focus, label ID and original bytes',
    capture ? 'Capture' : at,
  );
  return row;
}
