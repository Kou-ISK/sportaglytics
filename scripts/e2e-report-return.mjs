import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { review } from './e2e-observe-report.mjs';

const card = (page, name) => page.getByRole('region', { name, exact: true });
const action = (region, name) => region.getByRole('button', { name, exact: true });

export async function checkReportRanges(page, corrected) {
  for (const [name, value] of [
    ['Earliest', '2件'], ['NextPair', '2件'], ['LastRow', '1件'],
    ['Reviewed duration', corrected ? '2 秒' : '0 秒'],
    ['Reviewed', corrected ? '1件' : '0件'], ['FromEnd', '2 秒'],
  ]) await expect(card(page, name).locator('output')).toHaveText(value);
  const hits = process.platform === 'darwin' ? 4 : 6;
  await expect(card(page, 'Outcome labels')).toContainText('延べ' + hits + '件');
  await expect(card(page, 'Outcome labels')).toContainText('行「Scrum」 · 3件');
  await expect(card(page, 'Exact review')).toContainText('すべての行 · ' + (corrected ? 1 : 0) + '件');
  await expect(card(page, 'Third scrum')).toContainText(corrected ? '延べ5件' : '延べ4件');
  await expect(card(page, 'Third scrum')).toContainText('行「Scrum」 · 1件');
  const seen = card(page, 'Seen passes');
  const pending = card(page, 'Pending passes');
  await expect(seen).toContainText('行「Scrum」 · ' + (corrected ? 1 : 0) + '件');
  await expect(seen).toContainText('同じ場面にグループ「Review state」あり');
  await expect(pending).toContainText('行「Scrum」 · ' + (corrected ? 1 : 2) + '件');
  await expect(pending).toContainText('同じ場面にグループ「Review state」なし');
  await expect(card(page, 'By phase')).toContainText('行「Scrum」 · 2件');
  // The actual coded end time is allowed to fall between display frames.
  await expect(card(page, 'SecondClip').locator('output')).toHaveText(/ 秒$/);
}

export async function correctFromReport({desktop, timeline, controls, until, disk, saved, at}) {
  const {page,button}=controls;
  await checkReportRanges(page, false);
  const pair=card(page, 'NextPair');
  await action(pair, '元の場面を確認').click();
  await expect(pair).toContainText('1 / 2 · Building · 6.00〜7.00 秒');
  await action(pair, '次へ').click();
  await expect(pair).toContainText('2 / 2 · Scrum · 7.00〜9.00 秒');
  await action(pair, 'タイムラインで選択').click();
  await expect(timeline.locator('[data-timeline-item-id][aria-pressed="true"]'))
    .toHaveAttribute('data-timeline-item-id', 'unselected');
  await at(7);
  await expect.poll(disk).toEqual(saved);
  await action(page, 'ラベル').click();
  await focusShortcutWindow(desktop, page, until);
  await page.keyboard.press('j');
  const corrected=structuredClone(saved);
  corrected.instances.find(item=>item.id==='unselected').labels.push({group:'Review state',name:'Reviewed'});
  await expect.poll(disk).toEqual(corrected);
  await button('j').click();
  await action(page,'Report').click();
  await checkReportRanges(page,true);
  await expect.poll(disk).toEqual(corrected);
  console.log('PASS report return: 5th and 6th by start, select 6th at 7, Label key and click, only one label added');
  return corrected;
}

export async function replayCorrection(desktop,page) {
  await checkReportRanges(page,true);
  await review(await desktop.firstWindow(),action(card(page,'Outcome labels'),'場面を再生'),3,[1,3]);
  for (const name of ['Exact review', 'Third scrum'])
    await review(await desktop.firstWindow(),action(card(page,name),'場面を再生'),1,[7,9]);
  console.log('PASS label occurrences and unique evidence, corrected pair and bounded scene after restart');
  await review(await desktop.firstWindow(),action(card(page,'Reviewed'),'場面を再生'),1,[7,9]);
  await review(await desktop.firstWindow(),action(card(page,'NextPair'),'場面を再生'),2,[6,7]);
  await review(await desktop.firstWindow(), action(card(page,'Pending passes'),'場面を再生'), 1, [4,6]);
  await review(await desktop.firstWindow(), action(card(page,'Seen passes'),'場面を再生'), 1, [7,9]);
  console.log('PASS GROUP correction and cold reopen: pending 2 to 1, seen 0 to 1, separate 4..6 and 7..9 video');
  const duration = card(page, 'Reviewed duration');
  await duration.locator('summary').click();
  await review(await desktop.firstWindow(), action(duration, '場面を再生'), 1, [7, 9]);
  console.log('PASS bound LENGTH: row 6/4/6, label 0/2, saved 7..9 video');
  console.log('PASS cold Report selection: reviewed singleton and bounded pair matched video');
}
