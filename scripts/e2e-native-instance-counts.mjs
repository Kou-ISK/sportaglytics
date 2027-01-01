import {verifyReportPackages,verifySavedFrom} from './e2e-report-packages.mjs';
import { authorTime, reopenTime } from './e2e-report-authoring.mjs';
import { correctFromReport, checkReportRanges } from './e2e-report-return.mjs';
import { verifyLabelChoices, checkMetricValues, editWithReportOpen, verifySavedMetrics } from './e2e-report-metrics.mjs';
import { verifyFilteredReport } from './e2e-filtered-report.mjs';
import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { openArchivedFields } from './e2e-native-recording-fields.mjs';

// The package already contains six multi-label scenes. The new Code has
// a different name from both its identifier and the literal-row counter.
export async function verifyInstanceCounts({
  desktop, root, openFile, timeline, until, at, disk, previous, cold = false,
}) {
  const controls = await openArchivedFields({ desktop, root, openFile, name: 'filter-labels' });
  const { button, page } = controls;
  await page.getByRole('button', { name: 'コード', exact: true }).click();
  const check = async n => {
    for (const [key, value] of [['c', n], ['k', n + 6], ['u', 3]])
      await expect(button(key).locator('output')).toHaveText(String(value));
    await expect(button('r').locator('output')).toHaveText(['0%', '33%', '67%'][n]);
    await expect(button('r')).toHaveCSS('background-color', n===2 ? 'rgb(255, 204, 0)' : 'rgb(204, 0, 0)');
    await expect(button('y').locator('output')).toHaveText('2');
    await expect(button('b').locator('output')).toHaveCount(0);
    await expect(button('b')).toHaveAttribute('title', /Report/);
    await expect(button('g').locator('output')).toHaveCount(0);
    await expect(button('g')).toHaveAttribute('title', /スクリプト/);
  };
  await check(cold ? 2 : 0);
  const press = async (target, key) => {
    await focusShortcutWindow(desktop, target, until);
    await target.keyboard.press(key);
  };
  if (!cold) {
    await button('r').click();
    await press(page, 'r');
    await expect(button('r')).not.toHaveAttribute('data-code-window-recording', 'true');
    await button('n').click();
    await press(page, 'n');
    await expect(button('n')).not.toHaveAttribute('data-code-window-recording', 'true');
    await page.getByRole('button', { name: 'Report', exact: true }).click();
    await checkMetricValues(page, { empty: true });
    await page.getByRole('button', { name: 'コード', exact: true }).click();
    await check(0);
    await button('g').click();
    await press(page, 'g');
    await button('b').click();
    await press(page, 'b');
    const code = button('c');
    const seek = async time => {
      await timeline.evaluate(time =>
        window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time }), time);
      await at(time);
    };
    await seek(1);
    await press(page, 'y');
    await expect(button('y')).toHaveAttribute('data-code-window-recording', 'true');
    await press(page, 'Escape');
    await expect(button('y')).not.toHaveAttribute('data-code-window-recording', 'true');
    await check(0);
    assert.deepEqual(await disk(), previous);
    for (const [index, start] of [2, 8].entries()) {
      await seek(start);
      if (!index) await code.click();
      else await press(timeline, 'c');
      await expect(code).toHaveAttribute('data-code-window-recording', 'true');
      await check(index);
      if (index === 0) await button('d').click();
      else await press(page, 'd');
      await seek(start + 1);
      if (!index) await press(page, 'c');
      else await code.click();
      await check(index + 1);
    }
    await expect.poll(async () => (await disk()).instances.length).toBe(8);
  }
  let saved = await disk();
  assert.deepEqual(saved.instances.filter(item => item.actionName !== 'Checks'),
    previous.instances.filter(item => item.actionName !== 'Checks'));
  const added = saved.instances.filter(item => item.actionName === 'Checks')
    .sort((a, b) => a.startTime - b.startTime);
  assert.equal(added.length, 2);
  for (const [i, start] of [2, 8].entries()) {
    assert.deepEqual(added[i].labels, [{group: 'Source', name: 'Direct'}]);
    assert.ok(Math.abs(added[i].startTime - start) < .05);
    assert.ok(Math.abs(added[i].endTime - start - 1) < .05);
    await timeline.getByTestId('timeline-instance-' + added[i].id).waitFor();
  }
  if (cold) assert.deepEqual(saved, previous);
  await page.getByRole('button', { name: 'Report', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Checks', exact: true }))
    .toContainText('行「Checks」 · 2件');
  await expect(page.getByRole('region', { name: 'Total', exact: true }))
    .toContainText('すべての行 · 8件');
  await checkMetricValues(page);
  if (!cold) {
    await editWithReportOpen({desktop, timeline, page, disk, saved, until});
    saved = await correctFromReport({desktop, timeline, controls, until, disk, saved, at});
  } else await checkReportRanges(page, true);
  await verifyFilteredReport({ desktop, page, cold, root, until });
  await page.getByRole('button', { name: 'コード', exact: true }).click();
  await check(2);
  if (!cold) await controls.saveCopy(until);
  if (!cold) await authorTime({ desktop, page, root, disk, saved });
  await controls.unchanged();
  await page.close();
  if (cold) {
    const copy = await openArchivedFields({ desktop, root, openFile, name: 'filter-labels', reopenCopy: true });
    await verifySavedMetrics({ desktop, controls: copy, disk, saved });
    await reopenTime({ desktop, openFile, root, disk, saved });
  }
  assert.deepEqual(await disk(), saved);
  const observed = await openArchivedFields({
    desktop, root, openFile, name: 'observed-report', reopenCopy: cold, copyName: 'Observation.stcw',
  });
  const panel = observed.page;
  await panel.getByRole('button', { name: 'コード', exact: true }).click();
  await observed.button('b').click();
  await press(panel, 'b');
  await expect(observed.button('b')).not.toHaveAttribute('data-code-window-recording', 'true');
  await panel.getByRole('button', { name: 'Report', exact: true }).click();
  const card = name => panel.getByRole('region',{ name, exact:true });
  await expect(card('Share').locator('output')).toHaveText('75%');
  await expect(card('Pass graph').locator('output')).toHaveText(['2件','2件']);
  await expect(card('Review')).toContainText('行「Scrum」 · 2件');
  if(!cold) await verifyReportPackages({desktop,panel,root,saved});
  else await verifySavedFrom({desktop,panel,root});
  await verifyLabelChoices(desktop, panel);
  if (!cold) await observed.saveCopy(until);
  await observed.unchanged();
  await panel.close();
  assert.deepEqual(await disk(), saved);
  console.log('PASS observed archive: inert shortcut, filter playback, chart, duration, timeline unchanged', cold ? 'cold copy' : 'original');
  console.log('PASS native SHOW COUNT INSTANCES', cold ? 'cold' : 'click/key', added.map(c => c.startTime));
  return saved;
}
