import { replayCorrection } from './e2e-report-return.mjs';
import { expect } from 'playwright/test';
import { primaryModifier } from './e2e-platform.mjs';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { review } from './e2e-observe-report.mjs';

const card = (page, name) => page.getByRole('region', { name, exact: true });

export async function checkMetricValues(page, { empty = false, removed = false } = {}) {
  for (const [name, value] of [
    ['Share', removed ? '67%' : '75%'],
    ['Elapsed', removed ? '0:00:04' : '0:00:06'],
    ['Seconds', removed ? '4 秒' : '6 秒'],
    ['Row duration', removed ? '4 秒' : '6 秒'],
    ['Mean', empty ? '分母なし' : '00:01'],
    ['Pass caption', removed ? '3 passes' : '4 passes'],
    ['Cross row', removed ? '3件' : '4件'],
  ]) await expect(card(page, name).locator('output')).toHaveText(value);
  await expect(card(page,'Pass graph').locator('output')).toHaveText([removed ? '1件' : '2件','2件']);
  await expect(card(page,'Segment share').locator('output')).toHaveText(removed ? ['67%','33%'] : ['75%','25%']);
  const rate = card(page,'Conversion');
  await expect(rate.locator('output')).toHaveText(empty ? '0%' : removed ? '100%' : '67%');
  await expect(rate.getByRole('img',{name:'集計の指定色'})).toHaveCSS('background-color',
    empty ? 'rgb(204, 0, 0)' : removed ? 'rgb(0, 153, 0)' : 'rgb(255, 204, 0)');
  await expect(card(page, 'Mismatched')).toHaveCount(0);
}

export async function editWithReportOpen({ desktop, timeline, page, disk, saved, until }) {
  // Exercise the real detached Timeline while the Code Window stays in Report.
  const section = card(page, 'Share');
  await section.locator('summary').click();
  await expect(section).toContainText('行「Scrum」 · 3件');
  await expect(section).toContainText('行「Carry」 · 2件');
  await focusShortcutWindow(desktop, timeline, until);
  const bar = timeline.getByTestId('timeline-instance-second');
  await bar.click();
  await expect(bar).toHaveAttribute('aria-pressed', 'true');
  await timeline.keyboard.press('Delete');
  await expect(bar).toHaveCount(0);
  await expect.poll(async () => (await disk()).instances)
    .toEqual(saved.instances.filter(scene => scene.id !== 'second'));
  await checkMetricValues(page, { removed: true });
  await expect(section).toContainText('行「Scrum」 · 2件');
  await expect(card(page, 'Review')).toContainText('行「Scrum」 · 1件');
  await timeline.keyboard.press(primaryModifier + '+z');
  await expect(bar).toHaveCount(1);
  await expect.poll(disk).toEqual(saved);
  await checkMetricValues(page);
  await expect(section).toContainText('行「Scrum」 · 3件');
  console.log('PASS live Report refresh: duration 6/4/6, share 75/67/75, cross-row 4/3/4, persisted Undo');
}

export async function verifySavedMetrics({ desktop, controls, disk, saved }) {
  const { page } = controls;
  await page.getByRole('button', { name: 'Report', exact: true }).click();
  await checkMetricValues(page);
  await verifyLabelChoices(desktop, page);
  const caption = card(page, 'Pass caption');
  await caption.locator('summary').click();
  await review(await desktop.firstWindow(), caption.getByRole('button', { name: '場面を再生' }).nth(1), 2, [5.5,6.5]);
  console.log('PASS cold STRING caption: summed counts, original second operand playback');
  const section = card(page, 'Seconds');
  await section.locator('summary').click();
  await expect(section).toContainText('行「Scrum」 · 3件');
  await review(await desktop.firstWindow(), section.getByRole('button', {name:'場面を再生'}), 3, [1, 3]);
  const rate = card(page,'Conversion');
  await rate.locator('summary').click();
  await expect(rate).toContainText('行「Scrum」 · 3件');
  await expect(rate).toContainText('行「Checks」 · 2件');
  await review(await desktop.firstWindow(), rate.getByRole('button', { name: '場面を再生' }).nth(1), 2, [2,3]);
  console.log('PASS cold count palette and video: 2/3, 67%, first numerator 2..3');
  const chart = card(page, 'Pass graph');
  await review(await desktop.firstWindow(),chart.getByRole('button',{name:'From set の場面を再生',exact:true}),2,[4,6]);
  await review(await desktop.firstWindow(),chart.getByRole('button',{name:'From phase の場面を再生',exact:true}),2,[5.5,6.5]);
  console.log('PASS CHART direct playback from each explicit series');
  await chart.locator('summary').click();
  await review(await desktop.firstWindow(),chart.getByRole('button',{name:'場面を再生',exact:true}).nth(1),2,[5.5,6.5]);
  console.log('PASS cold CHART: rows, counts, shares, linked playback');
  await replayCorrection(desktop,page);
  await controls.unchanged();
  await page.close();
  await expect.poll(disk).toEqual(saved);
  console.log('PASS saved Report: original bytes, cold STCW arithmetic and matching live video');
}

export async function verifyLabelChoices(desktop, page) {
  const filter = card(page, 'ラベル絞り込み · Scrum');
  const choice = name => filter.getByRole('button', { name, exact:true });
  await expect(filter.locator('output')).toHaveCount(0);
  await choice('Other').click();
  await expect(filter.locator('output')).toHaveText('Other · 3回');
  await choice('Absent').click();
  await expect(choice('Other')).toHaveAttribute('aria-pressed','false');
  await expect(filter.locator('output')).toHaveText('Absent · 0回');
  await expect(choice('場面を再生').first()).toBeDisabled();
  await choice('Pass').click();
  await expect(filter.locator('output')).toHaveText('Pass · 2回');
  await expect(filter).toContainText('行「Scrum」 · 2件');
  await review(await desktop.firstWindow(),choice('場面を再生').first(),2,[4,6]);
  await filter.locator('summary').click();
  await expect(filter).toContainText('すべての行 · 5件');
  await review(await desktop.firstWindow(),choice('場面を再生').last(),5,[4,6]);
  await choice('Pass').click();
  await expect(filter.locator('output')).toHaveCount(0);
  console.log('PASS Filter Labels: exclusive, zero, row 2 vs movie 5, playback');
}
